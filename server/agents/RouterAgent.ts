import { getChatCompletion } from '../services/openai';
import { getCurrentDateTimePrompt } from '../utils/time';

export type AgentType = 'vision' | 'coding' | 'automation' | 'research' | 'general';

export class RouterAgent {
  static async route(query: string, hasScreenshot: boolean, clientTime?: string, clientTimezone?: string): Promise<AgentType> {
    // Force vision agent if a screenshot is provided and query wants an analysis of it
    if (hasScreenshot && (!query || query.toLowerCase().includes('explain') || query.toLowerCase().includes('see') || query.toLowerCase().includes('what') || query.toLowerCase().includes('analyze') || query.toLowerCase().includes('convert') || query.toLowerCase().includes('error'))) {
      return 'vision';
    }

    const systemPrompt = `You are the master routing agent for Nexus Desktop AI.
Analyze the user's query and decide which specialized agent should handle it.

Your options are:
1. 'vision' - For analyzing screenshots, images, layouts, UI designs, or visual errors.
2. 'coding' - For writing, refactoring, explaining code, debugging software errors, or general programming help.
3. 'automation' - For browser workflows, searching the web via Playwright, scraping pages, filling forms, and automate online tasks.
4. 'research' - For detailed information gathering, general facts, answering questions, or retrieving knowledge.
5. 'general' - For normal conversation, chat, greetings, or simple tasks.

Respond ONLY with a JSON object in this format:
{
  "agent": "vision" | "coding" | "automation" | "research" | "general",
  "reason": "short explanation of routing choice"
}

${getCurrentDateTimePrompt(clientTime, clientTimezone)}`;

    try {
      const messages = [
        { role: 'system' as const, content: systemPrompt },
        { role: 'user' as const, content: `Query: "${query}"\nHas Screenshot: ${hasScreenshot}` }
      ];

      const responseText = await getChatCompletion(messages, 'json_object');
      const response = JSON.parse(responseText);
      
      console.log(`[Router Agent] Routed to: ${response.agent}. Reason: ${response.reason}`);
      return response.agent as AgentType;
    } catch (error) {
      console.error('[Router Agent] Error routing query, falling back to general:', error);
      return 'general';
    }
  }
}
