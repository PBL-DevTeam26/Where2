import { pool } from '../src/db.js';
import { transact } from '../src/pilot.js';
import { prepareMvpPilot, prepareMvpPilotV2 } from '../src/mvp-pilot-data.js';

try {
  console.log(JSON.stringify(await transact(process.argv.includes('--v2') ? prepareMvpPilotV2 : prepareMvpPilot)));
} finally {
  await pool.end();
}
