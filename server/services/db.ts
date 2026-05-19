import { Pool } from 'pg';
import { config } from '../config';

// Initialize connection pool
export const pool = new Pool({
  connectionString: config.databaseUrl,
  // Add reasonable timeouts
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
  max: 10,
});

export async function initDatabase() {
  console.log('Initializing PostgreSQL database schemas...');
  let client;
  try {
    client = await pool.connect();
    
    // Create tables
    await client.query(`
      CREATE TABLE IF NOT EXISTS conversations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
        sender VARCHAR(50) NOT NULL, -- 'user' | 'assistant' | 'system'
        content TEXT NOT NULL,
        screenshot_path TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS agent_tasks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
        agent_name VARCHAR(50) NOT NULL,
        status VARCHAR(50) NOT NULL, -- 'running' | 'completed' | 'failed'
        input TEXT,
        output TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        completed_at TIMESTAMP WITH TIME ZONE
      );
    `);

    console.log('PostgreSQL database schema initialized successfully.');
  } catch (error) {
    console.error('⚠️ Database Warning: PostgreSQL initialization failed.');
    console.error('Make sure PostgreSQL is running (e.g. docker-compose up).');
    console.error((error as Error).message);
  } finally {
    if (client) client.release();
  }
}
