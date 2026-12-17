import { pool, transact } from '../src/db.js';
import { initializeDatabase, migrate } from '../src/migrations.js';

try {
  if (process.argv.includes('--bootstrap')) {
    const { catalogVersion } = await transact(initializeDatabase);
    console.log(`Database ready with ${catalogVersion}.`);
  } else {
    await transact(migrate);
    console.log('Database migrations applied.');
  }
} finally {
  await pool.end();
}
