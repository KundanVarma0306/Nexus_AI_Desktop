import { RouterAgent } from './RouterAgent';
import { VisionAgent } from './VisionAgent';
import { CodingAgent } from './CodingAgent';
import { ResearchAgent } from './ResearchAgent';
import { AutomationAgent } from './AutomationAgent';
import { addMemory, queryMemory } from '../services/vector';
import { pool } from '../services/db';
import { streamChat, ChatMessage } from '../services/openai';

export interface OrchestrationCallbacks {
  onToken: (token: string) => void;
  onStatus: (agentName: string, status: 'running' | 'completed' | 'failed', msg: string) => void;
}

export class Orchestrator {
  static async handleUserQuery(
    query: string,
    screenshotBase64: string | null,
    history: ChatMessage[],
    callbacks: OrchestrationCallbacks
  ): Promise<string> {
    const conversationId = null; // Can associate with a PG conversation id if tracking multi-chats

    // 1. Dispatch Router Agent
    callbacks.onStatus('router', 'running', 'Routing query to target agent...');
    const targetAgent = await RouterAgent.route(query, !!screenshotBase64);
    callbacks.onStatus('router', 'completed', `Query routed to: ${targetAgent.toUpperCase()} AGENT.`);

    let finalResponse = '';

    // 2. Query Memory Agent for context
    callbacks.onStatus('memory', 'running', 'Searching vector database for context memories...');
    const memories = await queryMemory(query, 3);
    let memoryContext = '';
    if (memories && memories.length > 0) {
      memoryContext = '\n\n[CONTEXT MEMORIES FOUND FROM PAST CHATS]:\n' + 
        memories.map((m, idx) => `${idx + 1}. ${m.document}`).join('\n');
      callbacks.onStatus('memory', 'completed', `Retrieved ${memories.length} relevant context memory node(s).`);
    } else {
      callbacks.onStatus('memory', 'completed', 'No matching historical context memories found.');
    }

    // Append context memory if any
    const enrichedQuery = query + memoryContext;

    // 3. Dispatch to Target Agent
    try {
      if (targetAgent === 'vision' && screenshotBase64) {
        callbacks.onStatus('vision', 'running', 'Initializing image recognition analysis...');
        finalResponse = await VisionAgent.run(enrichedQuery, screenshotBase64, (msg) => {
          callbacks.onStatus('vision', 'running', msg);
        });
        
        // Since Vision is not streaming, we send the output token-by-token for animated feel
        const tokens = finalResponse.split(' ');
        for (const token of tokens) {
          callbacks.onToken(token + ' ');
          await new Promise((res) => setTimeout(res, 30));
        }
        
        callbacks.onStatus('vision', 'completed', 'Vision analysis task completed.');

      } else if (targetAgent === 'coding') {
        callbacks.onStatus('coding', 'running', 'Generating programming solution...');
        finalResponse = await CodingAgent.run(enrichedQuery, history, callbacks.onToken, (msg) => {
          callbacks.onStatus('coding', 'running', msg);
        });
        callbacks.onStatus('coding', 'completed', 'Coding task completed.');

      } else if (targetAgent === 'automation') {
        callbacks.onStatus('automation', 'running', 'Starting browser automation pipeline...');
        finalResponse = await AutomationAgent.run(enrichedQuery, (msg) => {
          callbacks.onStatus('automation', 'running', msg);
        });

        // Stream result text back
        const tokens = finalResponse.split(' ');
        for (const token of tokens) {
          callbacks.onToken(token + ' ');
          await new Promise((res) => setTimeout(res, 20));
        }

        callbacks.onStatus('automation', 'completed', 'Automation task completed.');

      } else if (targetAgent === 'research') {
        callbacks.onStatus('research', 'running', 'Assembling research context...');
        finalResponse = await ResearchAgent.run(enrichedQuery, history, callbacks.onToken, (msg) => {
          callbacks.onStatus('research', 'running', msg);
        });
        callbacks.onStatus('research', 'completed', 'Research synthesis complete.');

      } else {
        // General Agent flow
        callbacks.onStatus('general', 'running', 'Preparing chat response...');
        
        const systemPrompt = `You are the core assistant for Nexus Desktop AI. Keep responses concise, direct, and conversational.`;
        const messages: ChatMessage[] = [
          { role: 'system', content: systemPrompt },
          ...history,
          { role: 'user', content: enrichedQuery }
        ];

        finalResponse = await streamChat(messages, callbacks.onToken);
        callbacks.onStatus('general', 'completed', 'Chat response generated.');
      }

      // 4. Save to Persistent Memory async (Don't block the UI thread)
      if (finalResponse) {
        addMemory(`User: ${query} | Assistant: ${finalResponse}`).catch((err) => {
          console.error('Failed to index conversation in memory:', err);
        });
        
        // Log task in PostgreSQL if initialized
        try {
          await pool.query(
            'INSERT INTO agent_tasks (agent_name, status, input, output, completed_at) VALUES ($1, $2, $3, $4, NOW())',
            [targetAgent, 'completed', query, finalResponse]
          );
        } catch (e) {
          // ignore DB writing warning if PG is offline
        }
      }

    } catch (error) {
      console.error(`Error in Orchestrator executing agent [${targetAgent}]:`, error);
      callbacks.onStatus(targetAgent, 'failed', `Error: ${(error as Error).message}`);
      finalResponse = `Sorry, an error occurred in the **${targetAgent}** agent processing your request. Please try again.`;
      
      // Stream error message
      callbacks.onToken(finalResponse);
    }

    return finalResponse;
  }
}
