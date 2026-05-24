import { analyzeImage } from '../services/openai';

export class VisionAgent {
  static async run(
    query: string,
    screenshotBase64: string,
    onStatus: (msg: string) => void,
    clientTime?: string,
    clientTimezone?: string
  ): Promise<string> {
    onStatus('Processing screenshot metadata...');
    
    let prompt = query;
    if (!prompt || prompt.trim() === '') {
      prompt = 'Please analyze this screenshot. Describe what application is active, the content visible, and summarize any key elements or text you detect.';
    }

    onStatus('Sending screenshot to GPT-4o Vision engine...');
    const result = await analyzeImage(screenshotBase64, prompt, clientTime, clientTimezone);
    
    onStatus('Screenshot analysis complete.');
    return result;
  }
}
