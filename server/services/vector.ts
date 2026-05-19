import { ChromaClient } from 'chromadb';
import { config } from '../config';
import OpenAI from 'openai';

let chromaClient: ChromaClient | null = null;
let collection: any = null;
let useFallback = false;

// In-memory fallback database structure
interface MemoryNode {
  id: string;
  embeddings: number[];
  text: string;
  metadata: any;
}
const memoryFallbackDB: MemoryNode[] = [];

// Helper to calculate cosine similarity for in-memory fallback
function cosineSimilarity(vecA: number[], vecB: number[]): number {
  let dotProduct = 0.0;
  let normA = 0.0;
  let normB = 0.0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

import { getOpenAI, isMistralActive } from './openai';

async function getEmbedding(text: string): Promise<number[]> {
  try {
    const ai = getOpenAI();
    const model = isMistralActive() ? 'mistral-embed' : 'text-embedding-3-small';
    
    const response = await ai.embeddings.create({
      model,
      input: text,
    });
    return response.data[0].embedding;
  } catch (error) {
    console.error('Error generating embedding, returning mock vector:', error);
    const dim = isMistralActive() ? 1024 : 1536;
    return new Array(dim).fill(0).map(() => Math.random());
  }
}


export async function initVectorDb() {
  console.log('Initializing Vector Database...');
  try {
    chromaClient = new ChromaClient({ path: config.chromaUrl });
    
    // Check heartbeat to see if Chroma is online
    await chromaClient.heartbeat();
    
    collection = await chromaClient.getOrCreateCollection({
      name: 'nexus_memories',
    });
    console.log('ChromaDB collection "nexus_memories" initialized successfully.');
  } catch (error) {
    console.warn('⚠️ Vector DB Warning: ChromaDB connection failed. Falling back to in-memory semantic store.');
    console.warn('Start ChromaDB via Docker to enable persistent vector database storage.');
    useFallback = true;
  }
}

export async function addMemory(text: string, metadata: any = {}) {
  const id = Math.random().toString(36).substring(7);
  const embedding = await getEmbedding(text);

  if (useFallback || !collection) {
    // In-memory fallback save
    memoryFallbackDB.push({
      id,
      embeddings: embedding,
      text,
      metadata,
    });
    console.log(`[Memory Fallback] Added memory node: "${text.substring(0, 40)}..."`);
    return id;
  }

  try {
    await collection.add({
      ids: [id],
      embeddings: [embedding],
      metadatas: [metadata],
      documents: [text],
    });
    console.log(`[ChromaDB] Added memory node: "${text.substring(0, 40)}..."`);
    return id;
  } catch (error) {
    console.error('Failed to add memory to ChromaDB, saving in fallback:', error);
    memoryFallbackDB.push({
      id,
      embeddings: embedding,
      text,
      metadata,
    });
    return id;
  }
}

export async function queryMemory(queryText: string, limit: number = 3) {
  const queryEmbedding = await getEmbedding(queryText);

  if (useFallback || !collection) {
    // Perform in-memory Cosine Similarity search
    const scored = memoryFallbackDB.map((node) => {
      const score = cosineSimilarity(queryEmbedding, node.embeddings);
      return { document: node.text, metadata: node.metadata, score };
    });

    // Sort by descending score
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((match) => ({
      document: match.document,
      metadata: match.metadata,
      score: match.score,
    }));
  }

  try {
    const results = await collection.query({
      queryEmbeddings: [queryEmbedding],
      nResults: limit,
    });

    if (!results.documents || results.documents.length === 0) return [];
    
    const matched: any[] = [];
    for (let i = 0; i < results.documents[0].length; i++) {
      matched.push({
        document: results.documents[0][i],
        metadata: results.metadatas[0][i],
        score: results.distances ? 1 - results.distances[0][i] : 1, // convert distance to similarity score
      });
    }
    return matched;
  } catch (error) {
    console.error('ChromaDB query failed, querying fallback:', error);
    // query fallback
    const scored = memoryFallbackDB.map((node) => {
      const score = cosineSimilarity(queryEmbedding, node.embeddings);
      return { document: node.text, metadata: node.metadata, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((match) => ({
      document: match.document,
      metadata: match.metadata,
      score: match.score,
    }));
  }
}
