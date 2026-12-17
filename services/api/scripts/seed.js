import { pool, transact } from '../src/db.js';
import { DEMO_USER_ID } from '../src/domain.js';
import { seedLegacyQuizzes } from '../src/legacy-quiz-seeds.js';

try {
  const result = await transact(async db => {
    await db.query('INSERT INTO users(id, display_name) VALUES($1,$2) ON CONFLICT (id) DO NOTHING',
      [DEMO_USER_ID, 'Demo Explorer']);
    return seedLegacyQuizzes(db);
  });
  console.log(`Seeded ${result.features} features and ${result.quizzes} quiz packs.`);
} finally {
  await pool.end();
}
