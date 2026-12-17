import 'dotenv/config';
import pg from 'pg';

// Public local defaults match docker-compose.yml. DATABASE_URL overrides them.
const localDatabaseUrl = 'postgres://where2:where2_local_only@127.0.0.1:55433/where2';
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || localDatabaseUrl });

export async function transact(action) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
