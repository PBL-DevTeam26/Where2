import { readFile } from 'node:fs/promises';

const seedDirectory = new URL('../../../database/seeds/', import.meta.url);

export async function seedLegacyQuizzes(db) {
  const [features, quizzes] = await Promise.all(['features.json', 'quizzes.json'].map(async file =>
    JSON.parse(await readFile(new URL(file, seedDirectory), 'utf8'))));
  for (const f of features) {
    await db.query(`INSERT INTO features(code,domain,label) VALUES ($1,$2,$3)
      ON CONFLICT(code) DO UPDATE SET domain=EXCLUDED.domain,label=EXCLUDED.label`, [f.code,f.domain,f.label]);
  }
  for (const q of quizzes) {
    await db.query(`INSERT INTO quizzes(id,title,description,domain,xp_reward,is_published) VALUES($1,$2,$3,$4,$5,true)
      ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,domain=EXCLUDED.domain,xp_reward=EXCLUDED.xp_reward,is_published=true`,
      [q.id,q.title,q.description,q.domain,q.xpReward]);
    for (const [i,question] of q.questions.entries()) {
      await db.query(`INSERT INTO questions(id,quiz_id,prompt,position) VALUES($1,$2,$3,$4)
        ON CONFLICT(id) DO UPDATE SET prompt=EXCLUDED.prompt,position=EXCLUDED.position`, [question.id,q.id,question.prompt,i+1]);
      for (const [j,option] of question.options.entries()) {
        await db.query(`INSERT INTO options(id,question_id,label,position) VALUES($1,$2,$3,$4)
          ON CONFLICT(id) DO UPDATE SET label=EXCLUDED.label,position=EXCLUDED.position`, [option.id,question.id,option.label,j+1]);
        await db.query('DELETE FROM option_signals WHERE option_id=$1',[option.id]);
        for (const [code,strength] of Object.entries(option.signals)) {
          await db.query('INSERT INTO option_signals(option_id,feature_code,strength) VALUES($1,$2,$3)',[option.id,code,strength]);
        }
      }
    }
  }
  return { features: features.length, quizzes: quizzes.length };
}
