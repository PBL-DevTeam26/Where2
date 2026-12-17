import { Router } from 'express';
import { isDeepStrictEqual } from 'node:util';
import { pool, transact } from './db.js';
import { quizAnswers, quizLevel } from './domain.js';
import { buildProfileV2, profileFromSteps, quizDefinitionV2, quizStepsV2, requiresVegetarianMeal } from './mvp-quiz-v2.js';

const definition = quizDefinitionV2;
const quizVersion = definition.quizVersion;
const xpPerRound = 100;
const xpKey = round => `quiz:${quizVersion}:${round}`;
const xpKeys = [xpKey(1), xpKey(2)];

function roundComplete(steps, recorded, round) {
  const roundSteps = steps.filter(step => step.roundNumber === round);
  return roundSteps.length > 0 && roundSteps.every(step => Object.hasOwn(recorded, step.id));
}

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

export async function preferenceProgress(db, userId) {
  const { rows: [{ recorded, xp }] } = await db.query(
    `SELECT COALESCE((SELECT quiz_answers FROM mvp_preference_profiles WHERE user_id=$1 AND quiz_version=$2), '{}') AS recorded,
      (SELECT COALESCE(SUM(amount),0)::int FROM xp_events WHERE user_id=$1 AND event_key=ANY($3::text[])) AS xp`,
    [userId, quizVersion, xpKeys]
  );
  const steps = quizStepsV2(definition, recorded);
  const { features, interest } = profileFromSteps(steps, recorded);
  const questions = steps.flatMap(step => step.questions);
  const preferences = [
    ...Object.entries(interest).map(([kind, score]) => [`interest_${kind}`, score]),
    ...Object.entries(features),
  ].map(([code, score]) => ({ code, label: questions.find(question => question.id === code).prompt, score }));
  return {
    xp,
    level: quizLevel(xp),
    completedRounds: [1, 2].filter(round => roundComplete(steps, recorded, round)).length,
    completedQuizIds: steps.filter(step => Object.hasOwn(recorded, step.id)).map(step => step.id),
    profileStatus: preferenceState(recorded).profileStatus,
    preferences,
  };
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
      if (roundComplete(quizStepsV2(definition, updated), updated, quiz.roundNumber)) {
        await db.query('INSERT INTO xp_events(user_id,event_key,amount) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
          [req.userId, xpKey(quiz.roundNumber), xpPerRound]);
      }
      return { state: clientState(updated) };
    });
    if (result.status) return res.status(result.status).json({ error: { message: result.message } });
    res.json(result.state);
  });
  return router;
}
