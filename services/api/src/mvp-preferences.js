import { Router } from 'express';
import { isDeepStrictEqual } from 'node:util';
import { pool } from './db.js';
import { transact } from './pilot.js';
import { quizAnswers } from './mvp-pilot-domain.js';
import { buildProfileV2, pilotDefinitionV2, quizStepsV2, requiresVegetarianMeal } from './mvp-pilot-v2.js';

const definition = pilotDefinitionV2;
const quizVersion = definition.quizVersion;

async function savedAnswers(db, userId) {
  const { rows } = await db.query(
    'SELECT quiz_answers FROM mvp_preference_profiles WHERE user_id=$1 AND quiz_version=$2', [userId, quizVersion]
  );
  return rows[0]?.quiz_answers ?? {};
}

function preferenceState(recorded) {
  const profile = buildProfileV2(definition, recorded);
  const hasSignals = profile && (Object.values(profile.features).some(value => value !== 0) ||
    Object.keys(profile.interest).length > 0);
  return {
    profile, profileStatus: hasSignals ? 'ready' : profile ? 'no_signals' : 'incomplete',
    vegetarianRequired: requiresVegetarianMeal(recorded['restaurant-followup']?.requires_vegetarian_meal),
  };
}

export async function recommendationProfile(db, userId) {
  return preferenceState(await savedAnswers(db, userId));
}

function clientState(recorded) {
  const { profileStatus } = preferenceState(recorded);
  const steps = quizStepsV2(definition, recorded);
  return { quizVersion, profileStatus, completedQuizIds: steps.filter(step => Object.hasOwn(recorded, step.id)).map(step => step.id),
    quizzes: steps.map(step => ({ ...step, questions: step.questions.map(question => ({
      ...question, options: question.options.map(({ id, label }) => ({ id, label })),
    })) })) };
}

export function mvpPreferenceRouter() {
  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.get('/', async (req, res) => res.json(clientState(await savedAnswers(pool, req.userId))));
  router.put('/quizzes/:id', async (req, res) => {
    const result = await transact(async db => {
      // Serialize quiz submissions per user including the first answer.
      await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [req.userId]);
      const recorded = await savedAnswers(db, req.userId);
      const steps = quizStepsV2(definition, recorded);
      const quiz = steps.find(step => step.id === req.params.id);
      const answers = quiz && quizAnswers(quiz, req.body?.answers);
      if (!answers) return { status: 400, message: 'Vælg ét gyldigt svar til hvert spørgsmål i det aktuelle trin.' };
      if (isDeepStrictEqual(recorded[quiz.id], answers)) return { state: clientState(recorded) };
      const next = steps.find(step => !Object.hasOwn(recorded, step.id));
      if (next?.id !== quiz.id) return { status: 409, message: 'Quizzen er allerede gemt eller ligger i et senere trin.' };
      const updated = { ...recorded, [quiz.id]: answers };
      await db.query(`INSERT INTO mvp_preference_profiles(user_id,quiz_version,quiz_answers) VALUES($1,$2,$3)
        ON CONFLICT(user_id) DO UPDATE SET quiz_version=EXCLUDED.quiz_version,quiz_answers=EXCLUDED.quiz_answers`,
      [req.userId, quizVersion, updated]);
      return { state: clientState(updated) };
    });
    if (result.status) return res.status(result.status).json({ error: { message: result.message } });
    res.json(result.state);
  });
  return router;
}
