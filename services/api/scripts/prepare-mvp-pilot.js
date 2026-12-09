import { pool } from '../src/db.js';
import { transact } from '../src/pilot.js';
import { prepareMvpPilot, prepareMvpPilotV2 } from '../src/mvp-pilot-data.js';

try {
  console.log(JSON.stringify(await transact(process.argv.includes('--v1') ? prepareMvpPilot : prepareMvpPilotV2)));
} finally {
  await pool.end();
}
