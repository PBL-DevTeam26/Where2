import { createApp } from './app.js';
import { pool } from './db.js';
import { transact } from './pilot.js';
import { initializeDatabase } from './migrations.js';

try {
  await transact(initializeDatabase);
} catch (error) {
  await pool.end();
  throw error;
}

const port=Number(process.env.PORT)||3101;
createApp().listen(port,'0.0.0.0',()=>console.log(`ExploreXP API listening on ${port} (DEMO MODE; no auth)`));
