import { pool } from '../src/db.js';
import { transact } from '../src/pilot.js';
import { prepareMvpPilot } from '../src/mvp-pilot-data.js';

try {
  console.log(JSON.stringify(await transact(prepareMvpPilot)));
} finally {
  await pool.end();
}
