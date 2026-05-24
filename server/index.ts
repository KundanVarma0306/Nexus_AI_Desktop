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
  let isGenerationAborted = false;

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

      if (data.type === 'abort_generation') {
        console.log('[WebSocket] Received abort_generation request.');
        isGenerationAborted = true;
        return;
      }

      if (data.type === 'user_message') {
        const { text, screenshot, clientTime, clientTimezone } = data;
        const assistantMessageId = Math.random().toString(36).substring(7);

        isGenerationAborted = false;

        // Prep user message for history
        chatHistory.push({ role: 'user', content: text });

        // Start message block on client
        send({ type: 'message_start', messageId: assistantMessageId });

        try {
          // Execute orchestrator
          const responseText = await Orchestrator.handleUserQuery(
            text,
            screenshot,
            chatHistory,
            {
              isAborted: () => isGenerationAborted,
              onToken: (token) => {
                if (isGenerationAborted) {
                  throw new Error('GENERATION_ABORTED');
                }
                send({ type: 'token', messageId: assistantMessageId, token });
              },
              onStatus: (agentName, status, msg) => {
                if (isGenerationAborted) {
                  throw new Error('GENERATION_ABORTED');
                }
                send({
                  type: 'agent_status',
                  stepId: `step-${agentName}`,
                  agentName,
                  status,
                  message: msg,
                });
              },
            },
            clientTime,
            clientTimezone
          );

          // Append assistant response to local session history
          chatHistory.push({ role: 'assistant', content: responseText });
        } catch (err: any) {
          if (err.message === 'GENERATION_ABORTED') {
            console.log('[Orchestrator] Generation was aborted by the user.');
            send({ type: 'token', messageId: assistantMessageId, token: ' *[Generation stopped by user]*' });
          } else {
            console.error('[Error] Failed to process user message:', err);
            const errorMsg = `⚠️ Error processing query: ${err.message || 'An unexpected error occurred.'}`;
            send({ type: 'token', messageId: assistantMessageId, token: errorMsg });
          }
        } finally {
          // Finalize message block
          send({ type: 'message_end', messageId: assistantMessageId });
          isGenerationAborted = false;
        }

      } else if (data.type === 'voice_audio') {
        const { audio, clientTime, clientTimezone } = data;
        console.log(`[WebSocket] Received voice_audio payload. Base64 length: ${audio ? audio.length : 0} chars.`);
        const voiceStepId = 'voice-transcribe';

        send({
          type: 'agent_status',
          stepId: voiceStepId,
          agentName: 'voice',
          status: 'running',
          message: 'Decoding speech input via Whisper transcription...',
        });

        let transcribedText = '';
        try {
          console.log('[Voice] Transcribing audio buffer via Whisper API...');
          transcribedText = await transcribeAudio(audio);
          console.log(`[Voice] Transcription success: "${transcribedText}"`);
          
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
        } catch (transcribeErr: any) {
          console.error('[Voice Error] Transcription failed:', transcribeErr);
          
          send({
            type: 'agent_status',
            stepId: voiceStepId,
            agentName: 'voice',
            status: 'failed',
            message: `Transcription failed: ${transcribeErr.message}`,
          });

          // Create an assistant response showing the error message and close it
          const assistantMessageId = Math.random().toString(36).substring(7);
          send({ type: 'message_start', messageId: assistantMessageId });
          send({
            type: 'token',
            messageId: assistantMessageId,
            token: `⚠️ Transcription failed: ${transcribeErr.message || 'Check connection / API keys.'}`,
          });
          send({ type: 'message_end', messageId: assistantMessageId });
          return;
        }

        // Now process the query
        const assistantMessageId = Math.random().toString(36).substring(7);
        chatHistory.push({ role: 'user', content: transcribedText });
        send({ type: 'message_start', messageId: assistantMessageId });

        try {
          const responseText = await Orchestrator.handleUserQuery(
            transcribedText,
            null,
            chatHistory,
            {
              isAborted: () => isGenerationAborted,
              onToken: (token) => {
                if (isGenerationAborted) {
                  throw new Error('GENERATION_ABORTED');
                }
                send({ type: 'token', messageId: assistantMessageId, token });
              },
              onStatus: (agentName, status, msg) => {
                if (isGenerationAborted) {
                  throw new Error('GENERATION_ABORTED');
                }
                send({
                  type: 'agent_status',
                  stepId: `step-${agentName}`,
                  agentName,
                  status,
                  message: msg,
                });
              },
            },
            clientTime,
            clientTimezone
          );

          chatHistory.push({ role: 'assistant', content: responseText });
        } catch (queryErr: any) {
          if (queryErr.message === 'GENERATION_ABORTED') {
            console.log('[Orchestrator] Voice generation was aborted by the user.');
            send({ type: 'token', messageId: assistantMessageId, token: ' *[Generation stopped by user]*' });
          } else {
            console.error('[Voice Error] Orchestrator processing failed:', queryErr);
            send({
              type: 'token',
              messageId: assistantMessageId,
              token: `⚠️ Error processing query: ${queryErr.message || 'An unexpected error occurred.'}`,
            });
          }
        } finally {
          send({ type: 'message_end', messageId: assistantMessageId });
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
