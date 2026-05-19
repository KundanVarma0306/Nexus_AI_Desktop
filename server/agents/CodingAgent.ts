import { streamChat, ChatMessage } from '../services/openai';

export class CodingAgent {
  static async run(
    query: string,
    history: ChatMessage[],
    onToken: (token: string) => void,
    onStatus: (msg: string) => void
  ): Promise<string> {
    onStatus('Initializing programming sandbox analysis...');
    
    const systemPrompt = `You are the Coding Agent for Nexus Desktop AI, an expert software engineer.
Provide high-quality, production-ready code.
Wrap all code responses in markdown code blocks specify language (e.g. \`\`\`typescript, \`\`\`python).
Explain the implementation briefly and highlight potential edge cases, optimization tips, or security patterns.`;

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
