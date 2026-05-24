import * as dotenv from 'dotenv';
import * as path from 'path';

// Load environment variables from .env file
dotenv.config({ path: path.join(__dirname, '../.env') });

export interface Config {
  port: number;
  openaiApiKey: string;
  mistralApiKey: string;
  groqApiKey: string;
  databaseUrl: string;
  chromaUrl: string;
  uploadDir: string;
}

// Simple validation
const getEnv = (key: string, defaultValue?: string): string => {
  return process.env[key] || defaultValue || '';
};

const openaiKey = getEnv('OPENAI_API_KEY');
const mistralKey = getEnv('MISTRAL_API_KEY');
const groqKey = getEnv('GROQ_API_KEY');

if (!openaiKey && !mistralKey && !groqKey) {
  console.warn('⚠️ Configuration Warning: Neither OPENAI_API_KEY, MISTRAL_API_KEY, nor GROQ_API_KEY is configured in your .env file.');
}

export const config: Config = {
  port: parseInt(process.env.PORT || '3001', 10),
  openaiApiKey: openaiKey,
  mistralApiKey: mistralKey,
  groqApiKey: groqKey,
  databaseUrl: getEnv('DATABASE_URL', 'postgres://nexus_user:nexus_password@localhost:5432/nexus_db'),
  chromaUrl: getEnv('CHROMA_URL', 'http://localhost:8000'),
  uploadDir: path.join(__dirname, '../uploads'),
};

