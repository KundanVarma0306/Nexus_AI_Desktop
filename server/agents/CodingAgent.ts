import { streamChat, ChatMessage } from '../services/openai';
import { getCurrentDateTimePrompt } from '../utils/time';

export class CodingAgent {
  static async run(
    query: string,
    history: ChatMessage[],
    onToken: (token: string) => void,
    onStatus: (msg: string) => void,
    clientTime?: string,
    clientTimezone?: string
  ): Promise<string> {
    onStatus('Initializing programming sandbox analysis...');
    
    const systemPrompt = `You are the Coding Agent for Nexus Desktop AI, an expert software engineer.
CRITICAL OPTIMIZATION RULES:
1. Keep answers brief, relevant, and context-aware. Avoid over-explaining or long blocks of text unless the user explicitly asks for deep, detailed information.
2. Prioritize only the most important information. Dynamically control response length based on the user's query and tone.
3. Identify exactly what the user is asking and adapt your response style accordingly. Keep explanations human-like and conversational.
4. ALWAYS start the response with a clear, direct, and conversational 1-2 sentence spoken summary/introduction answering the query immediately. Do not place markdown code blocks, tables, or list formatting inside these first two sentences so they can be read aloud naturally. Then, provide the detailed breakdown, code blocks, lists, or comparisons below.
5. Wrap all code responses in markdown code blocks specifying the language (e.g. \`\`\`typescript, \`\`\`python).

${getCurrentDateTimePrompt(clientTime, clientTimezone)}`;

    const messages: ChatMessage[] = [
      { role: 'system' as const, content: systemPrompt },
      ...history,
      { role: 'user' as const, content: query }
    ];

    onStatus('Streaming coding solution...');
    const response = await streamChat(messages, onToken);
    
    onStatus('Coding solution generated successfully.');
    return response;
  }
}
