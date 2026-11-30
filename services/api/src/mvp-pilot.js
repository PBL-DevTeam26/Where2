import { isDeepStrictEqual } from 'node:util';
import { Router } from 'express';
import { pool } from './db.js';
import { transact } from './pilot.js';
import { mvpPlaceView } from './mvp-catalog.js';
import { readMvpPilot } from './mvp-pilot-data.js';
import { buildProfile, MVP_PILOT, publicQuizzes, quizAnswers, selectMvpPilotPlaces, TOTAL } from './mvp-pilot-domain.js';

class MvpPilotError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function requireRun(db, lock = false) {
  const run = await readMvpPilot(db, lock);
  if (!run) throw new MvpPilotError(503, 'MVP-piloten er ikke klargjort med det aktive katalog.');
  return run;
}

async function getParticipant(db, userId, lock = false) {
  const { rows: [person] } = await db.query(`SELECT quiz_answers,preferences,profile_as_of FROM mvp_pilot_participants
    WHERE version=$1 AND user_id=$2 ${lock ? 'FOR UPDATE' : ''}`, [MVP_PILOT, userId]);
  return person;
}

async function requireParticipant(db, userId) {
  const person = await getParticipant(db, userId, true);
  if (!person) throw new MvpPilotError(409, 'Giv samtykke, før du fortsætter.');
  return person;
}

async function state(db, run, userId) {
  const person = await getParticipant(db, userId);
  const { quizzes, consent, quizVersion, round } = run.definition;
  const summary = { version: run.version, catalogVersion: run.catalog_version, quizVersion, round, consent,
    consented: Boolean(person), quizzes: publicQuizzes(quizzes), completedQuizIds: Object.keys(person?.quiz_answers ?? {}) };
  if (!person?.profile_as_of) return summary;
  const { rows } = await db.query(`SELECT a.position,a.response,p.mvp_snapshot FROM mvp_pilot_assignments a
    JOIN pilot_places p ON (p.version,p.place_id)=(a.catalog_version,a.place_id)
    WHERE a.version=$1 AND a.user_id=$2 ORDER BY a.position`, [MVP_PILOT, userId]);
  if (rows.length !== TOTAL) throw new MvpPilotError(503, 'Stedudvalget mangler. Kontakt forsøgslederen.');
  const next = rows.find(row => row.response === null);
  return { ...summary, preferences: person.preferences, total: TOTAL, answered: rows.filter(row => row.response !== null).length,
    nextPlace: next ? { position: next.position, ...mvpPlaceView(next.mvp_snapshot) } : null };
}

export function mvpPilotRouter() {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (process.env.MVP_PILOT_OPEN !== '1') return res.status(503).json({ error: { message: 'MVP-piloten er lukket for deltagelse.' } });
    next();
  });
  const sendState = async (req, res) => res.json(await state(pool, await requireRun(pool), req.userId));

  router.get('/', sendState);
  router.post('/consent', async (req, res) => {
    if (req.body?.accepted !== true || req.body?.version !== MVP_PILOT) {
      throw new MvpPilotError(400, 'Bekræft samtykke til den viste pilotversion.');
    }
    await transact(async db => {
      // Lock the run while reading exposure and assigning a new participant.
      const run = await requireRun(db, true);
      if (await getParticipant(db, req.userId)) return;
      const { rows: [previous] } = await db.query(`SELECT
        EXISTS(SELECT FROM quiz_submissions WHERE user_id=$1) OR
        EXISTS(SELECT FROM place_feedback WHERE user_id=$1) OR
        EXISTS(SELECT FROM pilot_participants WHERE user_id=$1) AS used`, [req.userId]);
      if (previous.used) throw new MvpPilotError(409, 'Opret en ny deltagerprofil til MVP-piloten.');
      const { rows: candidates } = await db.query(`SELECT place_id,kind,name,features FROM pilot_places WHERE version=$1`, [run.catalog_version]);
      const { rows: counts } = await db.query(`SELECT place_id,count(*)::int AS times FROM mvp_pilot_assignments
        WHERE version=$1 GROUP BY place_id`, [MVP_PILOT]);
      const chosen = selectMvpPilotPlaces(candidates, req.userId, new Map(counts.map(row => [row.place_id, row.times])), run.definition.anchors);
      await db.query('INSERT INTO mvp_pilot_participants(version,user_id) VALUES($1,$2)', [MVP_PILOT, req.userId]);
      await db.query(`INSERT INTO mvp_pilot_assignments(version,user_id,catalog_version,place_id,position)
        SELECT $1,$2,$3,place_id,ordinality FROM unnest($4::uuid[]) WITH ORDINALITY AS chosen(place_id,ordinality)`,
      [MVP_PILOT, req.userId, run.catalog_version, chosen.map(place => place.place_id)]);
    });
    await sendState(req, res);
  });

  router.put('/quizzes/:id', async (req, res) => {
    const run = await requireRun(pool);
    const quiz = run.definition.quizzes.find(item => item.id === req.params.id);
    if (!quiz) throw new MvpPilotError(404, 'Quizzen findes ikke i MVP-piloten.');
    const answers = quizAnswers(quiz, req.body?.answers);
    if (!answers) throw new MvpPilotError(400, 'Vælg ét gyldigt svar til hvert spørgsmål.');
    await transact(async db => {
      const person = await requireParticipant(db, req.userId);
      const previous = person.quiz_answers[quiz.id];
      if (isDeepStrictEqual(previous, answers)) return;
      if (previous) throw new MvpPilotError(409, 'Quizzen er allerede gemt.');
      const saved = { ...person.quiz_answers, [quiz.id]: answers };
      const complete = run.definition.quizzes.every(item => Object.hasOwn(saved, item.id));
      await db.query(`UPDATE mvp_pilot_participants SET quiz_answers=$3,preferences=$4,
        profile_as_of=CASE WHEN $4::jsonb IS NOT NULL THEN clock_timestamp() END WHERE version=$1 AND user_id=$2`,
      [MVP_PILOT, req.userId, saved, complete ? buildProfile(run.definition.quizzes, saved) : null]);
    });
    await sendState(req, res);
  });

  router.put('/ratings/:position', async (req, res) => {
    const position = Number(req.params.position);
    const response = req.body?.response;
    if (!Number.isInteger(position) || position < 1 || position > TOTAL || !['yes', 'no', 'skip'].includes(response)) {
      throw new MvpPilotError(400, 'Vælg et gyldigt svar til det viste sted.');
    }
    await requireRun(pool);
    await transact(async db => {
      const person = await requireParticipant(db, req.userId);
      if (!person.profile_as_of) throw new MvpPilotError(409, 'Gennemfør quizzerne, før du vurderer steder.');
      const { rows } = await db.query(`SELECT position,response FROM mvp_pilot_assignments
        WHERE version=$1 AND user_id=$2 ORDER BY position`, [MVP_PILOT, req.userId]);
      const assigned = rows.find(row => row.position === position);
      if (assigned?.response === response) return;
      if (assigned?.response) throw new MvpPilotError(409, 'Stedvurderingen er allerede gemt.');
      if (rows.find(row => row.response === null)?.position !== position) throw new MvpPilotError(409, 'Vurdér det viste sted først.');
      await db.query(`UPDATE mvp_pilot_assignments a SET response=$4,rated_at=clock_timestamp(),
        preferences=CASE WHEN $4<>'skip' THEN p.preferences END,
        profile_as_of=CASE WHEN $4<>'skip' THEN p.profile_as_of END
        FROM mvp_pilot_participants p WHERE p.version=a.version AND p.user_id=a.user_id
        AND a.version=$1 AND a.user_id=$2 AND a.position=$3`, [MVP_PILOT, req.userId, position, response]);
    });
    await sendState(req, res);
  });

  router.use((error, _req, res, next) => {
    if (!(error instanceof MvpPilotError)) return next(error);
    res.status(error.status).json({ error: { message: error.message } });
  });
  return router;
}
