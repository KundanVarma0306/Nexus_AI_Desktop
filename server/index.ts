import express from 'express';
import * as http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import cors from 'cors';
import { config } from './config';
import { initDatabase } from './services/db';
import { initVectorDb } from './services/vector';
import { transcribeAudio, ChatMessage } from './services/openai';
import { Orchestrator } from './agents/Orchestrator';

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Health Check API
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'nexus-desktop-backend' });
});

// Setup HTTP & WebSocket Server
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

// Attach WS Server to HTTP upgrades
server.on('upgrade', (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request);
  });
});

wss.on('connection', (ws: WebSocket) => {
  console.log('WebSocket Client connected to Nexus Portal.');
  
  // Local chat history session
  const chatHistory: ChatMessage[] = [];

  // Helper to send messages
  const send = (payload: any) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  send({
    type: 'connection_success',
    message: 'Established secure link to Nexus Local Agent System.',
  });

  ws.on('message', async (message: string) => {
    try {
      const data = JSON.parse(message);

      if (data.type === 'user_message') {
        const { text, screenshot } = data;
        const assistantMessageId = Math.random().toString(36).substring(7);

        // Prep user message for history
        chatHistory.push({ role: 'user', content: text });

        // Start message block on client
        send({ type: 'message_start', messageId: assistantMessageId });

        // Execute orchestrator
        const responseText = await Orchestrator.handleUserQuery(
          text,
          screenshot,
          chatHistory,
          {
            onToken: (token) => {
              send({ type: 'token', messageId: assistantMessageId, token });
            },
            onStatus: (agentName, status, msg) => {
              send({
                type: 'agent_status',
                stepId: `step-${agentName}`,
                agentName,
                status,
                message: msg,
              });
            },
          }
        );

        // Append assistant response to local session history
        chatHistory.push({ role: 'assistant', content: responseText });
        
        // Finalize message block
        send({ type: 'message_end', messageId: assistantMessageId });

      } else if (data.type === 'voice_audio') {
        const { audio } = data;
        const voiceStepId = 'voice-transcribe';

        send({
          type: 'agent_status',
          stepId: voiceStepId,
          agentName: 'voice',
          status: 'running',
          message: 'Decoding speech input via Whisper transcription...',
        });

        try {
          const transcribedText = await transcribeAudio(audio);
          
          send({
            type: 'agent_status',
            stepId: voiceStepId,
            agentName: 'voice',
            status: 'completed',
            message: `Decoded audio input: "${transcribedText}"`,
          });

          // Send transcription to the UI input field
          send({
            type: 'voice_transcription',
            text: transcribedText,
          });

          // Wait a brief moment and auto-trigger Orchestration as a User Message!
          const assistantMessageId = Math.random().toString(36).substring(7);
          chatHistory.push({ role: 'user', content: transcribedText });

          send({ type: 'message_start', messageId: assistantMessageId });

          const responseText = await Orchestrator.handleUserQuery(
            transcribedText,
            null,
            chatHistory,
            {
              onToken: (token) => {
                send({ type: 'token', messageId: assistantMessageId, token });
              },
              onStatus: (agentName, status, msg) => {
                send({
                  type: 'agent_status',
                  stepId: `step-${agentName}`,
                  agentName,
                  status,
                  message: msg,
                });
              },
            }
          );

          chatHistory.push({ role: 'assistant', content: responseText });
          send({ type: 'message_end', messageId: assistantMessageId });

        } catch (transcribeErr) {
          console.error('Audio transcription error:', transcribeErr);
          send({
            type: 'agent_status',
            stepId: voiceStepId,
            agentName: 'voice',
            status: 'failed',
            message: `Transcription failed: ${(transcribeErr as Error).message}`,
          });
        }
      }
    } catch (err) {
      console.error('Failed to process client message:', err);
    }
  });

  ws.on('close', () => {
    console.log('WebSocket Client disconnected.');
  });
});

async function main() {
  // 1. Initialize databases
  await initDatabase();
  await initVectorDb();

  // 2. Start listening
  server.listen(config.port, () => {
    console.log(`🚀 Nexus Desktop Backend listening on http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error('Failed to launch Nexus Desktop Backend:', err);
  process.exit(1);
});
