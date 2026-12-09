import { pool } from '../src/db.js';
import { migrate } from '../src/migrations.js';
import { transact } from '../src/pilot.js';

try {
  await transact(migrate);
  console.log('Database migrations applied.');
} finally {
  await pool.end();
}
