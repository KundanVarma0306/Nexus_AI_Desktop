import { RouterAgent } from './RouterAgent';
import { VisionAgent } from './VisionAgent';
import { CodingAgent } from './CodingAgent';
import { ResearchAgent } from './ResearchAgent';
import { AutomationAgent } from './AutomationAgent';
import { addMemory, queryMemory } from '../services/vector';
import { pool } from '../services/db';
import { streamChat, ChatMessage } from '../services/openai';
import { getCurrentDateTimePrompt } from '../utils/time';

export interface OrchestrationCallbacks {
  onToken: (token: string) => void;
  onStatus: (agentName: string, status: 'running' | 'completed' | 'failed', msg: string) => void;
  isAborted?: () => boolean;
}

export class Orchestrator {
  static async handleUserQuery(
    query: string,
    screenshotBase64: string | null,
    history: ChatMessage[],
    callbacks: OrchestrationCallbacks,
    clientTime?: string,
    clientTimezone?: string
  ): Promise<string> {
    const conversationId = null; // Can associate with a PG conversation id if tracking multi-chats

    const checkAbort = () => {
      if (callbacks.isAborted?.()) {
        throw new Error('GENERATION_ABORTED');
      }
    };

    // 1. Dispatch Router Agent
    checkAbort();
    callbacks.onStatus('router', 'running', 'Routing query to target agent...');
    const targetAgent = await RouterAgent.route(query, !!screenshotBase64, clientTime, clientTimezone);
    checkAbort();
    callbacks.onStatus('router', 'completed', `Query routed to: ${targetAgent.toUpperCase()} AGENT.`);

    let finalResponse = '';

    // 2. Query Memory Agent for context
    checkAbort();
    callbacks.onStatus('memory', 'running', 'Searching vector database for context memories...');
    const memories = await queryMemory(query, 3);
    checkAbort();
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
        }, clientTime, clientTimezone);
        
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
        }, clientTime, clientTimezone);
        callbacks.onStatus('coding', 'completed', 'Coding task completed.');

      } else if (targetAgent === 'automation') {
        callbacks.onStatus('automation', 'running', 'Starting browser automation pipeline...');
        finalResponse = await AutomationAgent.run(enrichedQuery, (msg) => {
          callbacks.onStatus('automation', 'running', msg);
        }, clientTime, clientTimezone);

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
        }, clientTime, clientTimezone);
        callbacks.onStatus('research', 'completed', 'Research synthesis complete.');

      } else {
        // General Agent flow
        callbacks.onStatus('general', 'running', 'Preparing chat response...');
        
        const systemPrompt = `You are the core assistant for Nexus Desktop AI. Keep responses highly concise, direct, and conversational.
CRITICAL OPTIMIZATION RULES:
1. Keep answers brief, relevant, and context-aware. Avoid over-explaining or long blocks of text unless the user explicitly asks for deep, detailed information.
2. Prioritize only the most important information. Dynamically control response length based on the user's query and tone.
3. Identify exactly what the user is asking and adapt your response style accordingly. Keep explanations human-like and conversational.
4. ALWAYS start the response with a clear, direct, and conversational 1-2 sentence spoken summary/introduction answering the query immediately. Do not place markdown code blocks, tables, or list formatting inside these first two sentences so they can be read aloud naturally. Then, provide the detailed breakdown, code blocks, lists, or comparisons below.

${getCurrentDateTimePrompt(clientTime, clientTimezone)}`;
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

    } catch (error: any) {
      if (error?.message === 'GENERATION_ABORTED') {
        throw error;
      }
      console.error(`Error in Orchestrator executing agent [${targetAgent}]:`, error);
      callbacks.onStatus(targetAgent, 'failed', `Error: ${(error as Error).message}`);
      finalResponse = `Sorry, an error occurred in the **${targetAgent}** agent processing your request. Please try again.`;
      
      // Stream error message
      callbacks.onToken(finalResponse);
    }

    return finalResponse;
  }
}
