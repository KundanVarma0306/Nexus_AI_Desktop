import OpenAI from 'openai';
import { config } from '../config';
import * as fs from 'fs';
import * as path from 'path';

let openai: OpenAI | null = null;

export function getOpenAI(): OpenAI {
  if (!openai) {
    if (config.mistralApiKey) {
      console.log('🔗 [Nexus AI Service] Directing requests to Mistral AI (https://api.mistral.ai/v1)...');
      openai = new OpenAI({
        apiKey: config.mistralApiKey,
        baseURL: 'https://api.mistral.ai/v1',
      });
    } else {
      console.log('🔗 [Nexus AI Service] Directing requests to OpenAI...');
      openai = new OpenAI({
        apiKey: config.openaiApiKey || 'placeholder_key',
      });
    }
  }
  return openai;
}

export function isMistralActive(): boolean {
  return !!config.mistralApiKey;
}

export function getModel(type: 'chat' | 'vision'): string {
  if (isMistralActive()) {
    return type === 'vision' ? 'pixtral-12b-2409' : 'mistral-large-latest';
  }
  return 'gpt-4o';
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

/**
 * Stream responses token-by-token from target LLM model
 */
export async function streamChat(
  messages: ChatMessage[],
  onToken: (token: string) => void
): Promise<string> {
  try {
    const ai = getOpenAI();
    const model = getModel('chat');
    
    const stream = await ai.chat.completions.create({
      model,
      messages,
      stream: true,
    });

    let fullText = '';
    for await (const chunk of stream) {
      const token = chunk.choices[0]?.delta?.content || '';
      if (token) {
        fullText += token;
        onToken(token);
      }
    }
    return fullText;
  } catch (error) {
    console.error('Error in LLM streamChat:', error);
    throw error;
  }
}

/**
 * Perform single chat completion (e.g. routing)
 */
export async function getChatCompletion(
  messages: ChatMessage[],
  responseFormat?: 'json_object' | 'text'
): Promise<string> {
  try {
    const ai = getOpenAI();
    const model = getModel('chat');
    
    const response = await ai.chat.completions.create({
      model,
      messages,
      response_format: responseFormat ? { type: responseFormat } : undefined,
    });
    return response.choices[0]?.message?.content || '';
  } catch (error) {
    console.error('Error in LLM chat completion:', error);
    return '';
  }
}

/**
 * Transcribe WebM audio file via Whisper API (OpenAI fallback only)
 */
export async function transcribeAudio(base64Audio: string): Promise<string> {
  if (isMistralActive() && !config.openaiApiKey) {
    throw new Error('Local audio transcription requires an OpenAI key. Please use frontend Web Speech transcription instead.');
  }

  const tempDir = path.join(__dirname, '../../scratch');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  const tempFilePath = path.join(tempDir, `voice-${Date.now()}.webm`);
  
  try {
    const ai = getOpenAI();
    
    // Write audio buffer to file
    const audioBuffer = Buffer.from(base64Audio, 'base64');
    fs.writeFileSync(tempFilePath, audioBuffer);
    
    // Create read stream for Whisper API
    const response = await ai.audio.transcriptions.create({
      file: fs.createReadStream(tempFilePath),
      model: 'whisper-1',
    });
    
    return response.text;
  } catch (error) {
    console.error('Error in transcribeAudio:', error);
    throw error;
  } finally {
    // Clean up temporary file
    try {
      if (fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath);
      }
    } catch (cleanupError) {
      console.error('Failed to delete temp audio file:', cleanupError);
    }
  }
}

/**
 * Analyze a screenshot using LLM Vision capabilities
 */
export async function analyzeImage(base64Image: string, prompt: string): Promise<string> {
  try {
    const ai = getOpenAI();
    const model = getModel('vision');
    
    // Ensure base64 format is correctly prefixed
    const imageUrl = base64Image.startsWith('data:') 
      ? base64Image 
      : `data:image/png;base64,${base64Image}`;

    const response = await ai.chat.completions.create({
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: {
                url: imageUrl,
              },
            },
          ],
        },
      ],
      max_tokens: 1000,
    });

    return response.choices[0]?.message?.content || 'No explanation returned from vision model.';
  } catch (error) {
    console.error('Error analyzing image with LLM Vision:', error);
    throw error;
  }
}

