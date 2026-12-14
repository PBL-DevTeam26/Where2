
import { isDeepStrictEqual } from 'node:util';
import { Router } from 'express';
import { pool } from './db.js';
import { transact } from './pilot.js';
import { mvpPlaceView } from './mvp-catalog.js';
import { readMvpPilot } from './mvp-pilot-data.js';
import { buildProfile, publicQuizzes, quizAnswers, selectMvpPilotPlaces, TOTAL } from './mvp-pilot-domain.js';
import { buildProfileV2, ORDINAL_PILOTS, quizStepsV2 } from './mvp-pilot-v2.js';
import { mvpPilotOpen } from './mvp-config.js';

class MvpPilotError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const isV2 = run => ORDINAL_PILOTS.includes(run.version);

async function requireRun(db, userId, lock = false) {
  const run = await readMvpPilot(db, lock, userId);
  if (!run) throw new MvpPilotError(503, 'MVP-piloten er ikke klargjort.');
  return run;
}

async function getParticipant(db, run, userId, lock = false) {
  const { rows: [person] } = await db.query(`SELECT quiz_answers,preferences,profile_as_of FROM mvp_pilot_participants
    WHERE version=$1 AND user_id=$2 ${lock ? 'FOR UPDATE' : ''}`, [run.version, userId]);
  return person;
}

async function requireParticipant(db, run, userId) {
  const person = await getParticipant(db, run, userId, true);
  if (!person) throw new MvpPilotError(409, 'Giv samtykke, før du fortsætter.');
  return person;
}

function dietaryMatch(place, profile) {
  if (place.kind !== 'restaurant' || profile.vegetarianRequirement !== 'required') return undefined;
  // No visit date, group size, menu or booking has been confirmed in the pilot.
  // The combined feature alone does not establish a match for the planned visit.
  return 'unconfirmed';
}

async function state(db, run, userId) {
  const person = await getParticipant(db, run, userId);
  const { quizzes, consent, quizVersion, round, ratingScale } = run.definition;
  const v2 = isV2(run);
  const steps = v2 ? quizStepsV2(run.definition, person?.quiz_answers ?? {}) : quizzes;
  const summary = { version: run.version, catalogVersion: run.catalog_version, quizVersion, round, consent, ratingScale,
    consented: Boolean(person), quizzes: publicQuizzes(steps).map((quiz, index) => v2 ? {
      ...quiz, roundNumber: steps[index].roundNumber,
      questions: quiz.questions.map((question, i) => ({ ...question, hint: steps[index].questions[i].hint })),
    } : quiz), completedQuizIds: Object.keys(person?.quiz_answers ?? {}) };
  if (!person?.profile_as_of) return summary;
  const { rows } = await db.query(`SELECT a.position,a.place_id,a.response,p.features,p.mvp_snapshot
      ${v2 ? ',a.rating' : ''} FROM mvp_pilot_assignments a
    JOIN pilot_places p ON (p.version,p.place_id)=(a.catalog_version,a.place_id)
    WHERE a.version=$1 AND a.user_id=$2 ORDER BY a.position`, [run.version, userId]);
  if (rows.length !== TOTAL) throw new MvpPilotError(503, 'Stedudvalget mangler. Kontakt forsøgslederen.');
  const next = rows.find(row => row.response === null);
  let reflection;
  if (v2 && !next) {
    const saved = await db.query('SELECT 1 FROM mvp_pilot_reflections WHERE version=$1 AND user_id=$2', [run.version, userId]);
    reflection = { saved: Boolean(saved.rowCount), choices: rows.filter(row => [1, 2, 4, 5].includes(row.rating))
      .map(row => ({ id: row.place_id, name: row.mvp_snapshot.name, rating: row.rating })) };
  }
  return { ...summary, preferences: v2 ? person.preferences.features : person.preferences, total: TOTAL,
    answered: rows.filter(row => row.response !== null).length, reflection,
    nextPlace: next ? { id: next.place_id, position: next.position, ...mvpPlaceView(next.mvp_snapshot),
      features: next.features, contractVersion: next.mvp_snapshot.contractVersion,
      dietaryMatch: v2 ? dietaryMatch(next.mvp_snapshot, person.preferences) : undefined } : null };
}

async function selectPlaces(db, run, userId) {
  if (isV2(run)) {
    const { rows } = await db.query('SELECT slot FROM mvp_pilot_participants WHERE version=$1', [run.version]);
    const used = new Set(rows.map(row => row.slot));
    const slot = Object.keys(run.definition.assignments).sort().find(id => !used.has(id));
    if (!slot) throw new MvpPilotError(409, 'Alle deltagerpladser i denne runde er i brug.');
    return { slot, ids: run.definition.assignments[slot] };
  }
  const { rows: candidates } = await db.query('SELECT place_id,kind,name,features FROM pilot_places WHERE version=$1', [run.catalog_version]);
  const { rows: counts } = await db.query(`SELECT place_id,count(*)::int AS times FROM mvp_pilot_assignments
    WHERE version=$1 GROUP BY place_id`, [run.version]);
  return { ids: selectMvpPilotPlaces(candidates, userId, new Map(counts.map(row => [row.place_id, row.times])),
    run.definition.anchors).map(place => place.place_id) };
}

function readRating(run, body) {
  const { response, rating } = body ?? {};
  if (!isV2(run)) return ['yes', 'no', 'skip'].includes(response) ? { response } : null;
  if (response === 'rated' && Number.isInteger(rating) && rating >= 1 && rating <= 5) return { response, rating };
  if (['unknown', 'skip'].includes(response) && rating == null) return { response, rating: null };
  return null;
}

export function mvpPilotRouter() {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!mvpPilotOpen()) return res.status(503).json({ error: { message: 'MVP-piloten er lukket for deltagelse.' } });
    next();
  });
  const sendState = async (req, res) => res.json(await state(pool, await requireRun(pool, req.userId), req.userId));

  router.get('/', sendState);
  router.post('/consent', async (req, res) => {
    if (req.body?.accepted !== true) throw new MvpPilotError(400, 'Bekræft samtykke til den viste pilotversion.');
    await transact(async db => {
      // Serialize slot selection and keep the active release stable during enrollment.
      await db.query('SELECT version FROM mvp_catalog_state WHERE singleton FOR UPDATE');
      const run = await requireRun(db, req.userId, true);
      if (req.body.version !== run.version) throw new MvpPilotError(409, 'Pilotversionen er ændret. Åbn piloten igen.');
      if (await getParticipant(db, run, req.userId)) return;
      const { rows: [previous] } = await db.query(`SELECT
        EXISTS(SELECT FROM quiz_submissions WHERE user_id=$1) OR
        EXISTS(SELECT FROM place_feedback WHERE user_id=$1) OR
        EXISTS(SELECT FROM pilot_participants WHERE user_id=$1) AS used`, [req.userId]);
      if (previous.used) throw new MvpPilotError(409, 'Opret en ny deltagerprofil til MVP-piloten.');
      const { slot, ids } = await selectPlaces(db, run, req.userId);
      if (slot) await db.query('INSERT INTO mvp_pilot_participants(version,user_id,slot) VALUES($1,$2,$3)', [run.version, req.userId, slot]);
      else await db.query('INSERT INTO mvp_pilot_participants(version,user_id) VALUES($1,$2)', [run.version, req.userId]);
      await db.query(`INSERT INTO mvp_pilot_assignments(version,user_id,catalog_version,place_id,position)
        SELECT $1,$2,$3,place_id,ordinality FROM unnest($4::uuid[]) WITH ORDINALITY AS chosen(place_id,ordinality)`,
      [run.version, req.userId, run.catalog_version, ids]);
    });
    await sendState(req, res);
  });

  router.put('/quizzes/:id', async (req, res) => {
    const run = await requireRun(pool, req.userId);
    await transact(async db => {
      const person = await requireParticipant(db, run, req.userId);
      const v2 = isV2(run);
      const quizzes = v2 ? quizStepsV2(run.definition, person.quiz_answers) : run.definition.quizzes;
      const quiz = quizzes.find(item => item.id === req.params.id);
      if (!quiz) throw new MvpPilotError(404, 'Quizzen er ikke tilgængelig i dette trin.');
      const answers = quizAnswers(quiz, req.body?.answers);
      if (!answers) throw new MvpPilotError(400, 'Vælg ét gyldigt svar til hvert spørgsmål.');
      const previous = person.quiz_answers[quiz.id];
      if (isDeepStrictEqual(previous, answers)) return;
      if (previous || person.profile_as_of) throw new MvpPilotError(409, 'Quizzen er allerede gemt.');
      const saved = { ...person.quiz_answers, [quiz.id]: answers };
      const profile = v2 ? buildProfileV2(run.definition, saved) :
        quizzes.every(item => Object.hasOwn(saved, item.id)) ? buildProfile(quizzes, saved) : null;
      await db.query(`UPDATE mvp_pilot_participants SET quiz_answers=$3,preferences=$4,
        profile_as_of=CASE WHEN $4::jsonb IS NOT NULL THEN clock_timestamp() END WHERE version=$1 AND user_id=$2`,
      [run.version, req.userId, saved, profile]);
    });
    await sendState(req, res);
  });

  router.put('/ratings/:position', async (req, res) => {
    const position = Number(req.params.position);
    const run = await requireRun(pool, req.userId);
    const input = Number.isInteger(position) && position >= 1 && position <= TOTAL && readRating(run, req.body);
    if (!input) throw new MvpPilotError(400, 'Vælg et gyldigt svar til det viste sted.');
    await transact(async db => {
      const person = await requireParticipant(db, run, req.userId);
      if (!person.profile_as_of) throw new MvpPilotError(409, 'Gennemfør quizzerne, før du vurderer steder.');
      const { rows } = await db.query(`SELECT position,response ${isV2(run) ? ',rating' : ''} FROM mvp_pilot_assignments
        WHERE version=$1 AND user_id=$2 ORDER BY position`, [run.version, req.userId]);
      const assigned = rows.find(row => row.position === position);
      if (assigned?.response === input.response && assigned.rating === input.rating) return;
      if (assigned?.response) throw new MvpPilotError(409, 'Stedvurderingen er allerede gemt.');
      if (rows.find(row => row.response === null)?.position !== position) throw new MvpPilotError(409, 'Vurdér det viste sted først.');
      await db.query(`UPDATE mvp_pilot_assignments a SET response=$4,rated_at=clock_timestamp(),
        preferences=CASE WHEN $4 IN ('yes','no','rated') THEN p.preferences END,
        profile_as_of=CASE WHEN $4 IN ('yes','no','rated') THEN p.profile_as_of END
        ${isV2(run) ? ', rating=$5' : ''}
        FROM mvp_pilot_participants p WHERE p.version=a.version AND p.user_id=a.user_id
        AND a.version=$1 AND a.user_id=$2 AND a.position=$3`,
      isV2(run) ? [run.version, req.userId, position, input.response, input.rating] : [run.version, req.userId, position, input.response]);
    });
    await sendState(req, res);
  });

  router.put('/reflection', async (req, res) => {
    const run = await requireRun(pool, req.userId);
    const { placeId, note = '' } = req.body ?? {};
    if (!isV2(run) || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(placeId ?? '') ||
        typeof note !== 'string' || note.length > 2000) throw new MvpPilotError(400, 'Vælg et sted og brug højst 2000 tegn.');
    await transact(async db => {
      await requireParticipant(db, run, req.userId);
      const { rows: [status] } = await db.query(`SELECT
        EXISTS(SELECT FROM mvp_pilot_assignments WHERE version=$1 AND user_id=$2 AND response IS NULL) AS pending,
        EXISTS(SELECT FROM mvp_pilot_assignments WHERE version=$1 AND user_id=$2 AND place_id=$3 AND rating IN (1,2,4,5)) AS eligible`,
      [run.version, req.userId, placeId]);
      if (status.pending || !status.eligible) throw new MvpPilotError(409, 'Vælg et sted med en høj eller lav vurdering efter sidste sted.');
      await db.query(`INSERT INTO mvp_pilot_reflections(version,user_id,place_id,note) VALUES($1,$2,$3,$4)
        ON CONFLICT DO NOTHING`, [run.version, req.userId, placeId, note.trim() || null]);
    });
    await sendState(req, res);
  });

  router.use((error, _req, res, next) => {
    if (!(error instanceof MvpPilotError)) return next(error);
    res.status(error.status).json({ error: { message: error.message } });
  });
  return router;
}
