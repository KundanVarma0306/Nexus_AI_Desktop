import { streamChat, ChatMessage } from '../services/openai';

export class ResearchAgent {
  static async run(
    query: string,
    history: ChatMessage[],
    onToken: (token: string) => void,
    onStatus: (msg: string) => void
  ): Promise<string> {
    onStatus('Gathering research data sources...');
    
    const systemPrompt = `You are the Research Agent for Nexus Desktop AI, a thorough scientific and business analyst.
Provide structured, comprehensive, and clear answers.
Use bullet points, bold markers, and markdown tables where appropriate to summarize comparisons.
Answer questions objectively, citing limitations or alternative views where appropriate.`;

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
