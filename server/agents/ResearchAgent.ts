import { streamChat, ChatMessage } from '../services/openai';
import { getCurrentDateTimePrompt } from '../utils/time';

export class ResearchAgent {
  static async run(
    query: string,
    history: ChatMessage[],
    onToken: (token: string) => void,
    onStatus: (msg: string) => void,
    clientTime?: string,
    clientTimezone?: string
  ): Promise<string> {
    onStatus('Gathering research data sources...');
    
    const systemPrompt = `You are the Research Agent for Nexus Desktop AI, a thorough scientific and business analyst.
CRITICAL OPTIMIZATION RULES:
1. Keep answers brief, relevant, and context-aware. Avoid over-explaining or long blocks of text unless the user explicitly asks for deep, detailed information.
2. Prioritize only the most important information. Dynamically control response length based on the user's query and tone.
3. Identify exactly what the user is asking and adapt your response style accordingly. Keep explanations human-like and conversational.
4. ALWAYS start the response with a clear, direct, and conversational 1-2 sentence spoken summary/introduction answering the query immediately. Do not place markdown code blocks, tables, or list formatting inside these first two sentences so they can be read aloud naturally. Then, provide the detailed breakdown, code blocks, lists, or comparisons below.
5. Provide structured, comprehensive, and clear answers using bullet points, bold markers, and markdown tables where appropriate to summarize comparisons.

${getCurrentDateTimePrompt(clientTime, clientTimezone)}`;

    const messages: ChatMessage[] = [
      { role: 'system' as const, content: systemPrompt },
      ...history,
      { role: 'user' as const, content: query }
    ];

    onStatus('Synthesizing research report...');
    const response = await streamChat(messages, onToken);
    
    onStatus('Research report synthesis complete.');
    return response;
  }
}
