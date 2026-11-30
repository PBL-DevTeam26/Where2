import { isDeepStrictEqual } from 'node:util';
import { MVP_CATALOG, readMvpCatalog } from './mvp-catalog.js';
import { buildProfile, MVP_PILOT, pilotDefinition, quizAnswers, selectMvpPilotPlaces,
  validateMvpPilotDefinition } from './mvp-pilot-domain.js';

export async function prepareMvpPilot(db) {
  validateMvpPilotDefinition();
  const { rows: [active] } = await db.query('SELECT version FROM mvp_catalog_state WHERE singleton');
  if (active?.version !== MVP_CATALOG) throw new Error('The approved MVP catalog must be active');
  const { rows, audit, sha256 } = await readMvpCatalog(db, MVP_CATALOG);
  if (audit.errors.length) throw new Error(audit.errors.join('\n'));
  selectMvpPilotPlaces(rows, 'readiness');
  const definition = { ...pilotDefinition, catalogSha256: sha256 };
  const inserted = await db.query(`INSERT INTO mvp_pilot_runs(version,catalog_version,definition)
    VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [MVP_PILOT, MVP_CATALOG, definition]);
  const run = await readMvpPilot(db);
  if (!run || !isDeepStrictEqual(run.definition, definition)) throw new Error('MVP pilot run already has a different locked definition');
  return { version: run.version, catalogVersion: run.catalog_version, inserted: Boolean(inserted.rowCount) };
}

export async function readMvpPilot(db, lock = false) {
  const { rows: [run] } = await db.query(`SELECT r.* FROM mvp_pilot_runs r
    JOIN pilot_versions c ON c.id=r.catalog_version
    JOIN mvp_catalog_state s ON s.singleton AND s.version=r.catalog_version
    WHERE r.version=$1 AND c.definition->>'sha256'=r.definition->>'catalogSha256'
    ${lock ? 'FOR UPDATE OF r' : ''}`, [MVP_PILOT]);
  return run;
}

function reconstructProfile(quizzes, recorded) {
  for (const quiz of quizzes) {
    const raw = Object.entries(recorded[quiz.id] ?? {}).map(([questionId, optionId]) => ({ questionId, optionId }));
    if (!quizAnswers(quiz, raw)) throw new Error('Export contains incomplete or invalid saved quiz answers');
  }
  return buildProfile(quizzes, recorded);
}

export async function exportMvpFeedback(db) {
  const { rows } = await db.query(`SELECT a.user_id,a.place_id,p.kind,a.response='yes' AS label,
    a.preferences,p.features AS place_features,p.name AS place_name,a.version AS pilot_version,
    a.catalog_version,a.position,
    r.definition->>'quizVersion' AS quiz_version,r.definition->>'profileVersion' AS profile_version,
    r.definition->>'contractVersion' AS contract_version,r.definition->>'encoderVersion' AS encoder_version,
    (r.definition->>'round')::int AS round,
    to_char(a.profile_as_of AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS profile_as_of,
    to_char(a.rated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS rated_at,
    u.quiz_answers,r.definition->'quizzes' AS quiz_definition
    FROM mvp_pilot_assignments a JOIN mvp_pilot_runs r USING (version,catalog_version)
    JOIN mvp_pilot_participants u USING (version,user_id)
    JOIN pilot_places p ON (p.version,p.place_id)=(a.catalog_version,a.place_id)
    WHERE a.version=$1 AND a.response IN ('yes','no') ORDER BY a.user_id,a.position`, [MVP_PILOT]);
  return rows.map(({ quiz_answers, quiz_definition, ...row }) => {
    if (!isDeepStrictEqual(reconstructProfile(quiz_definition, quiz_answers), row.preferences)) {
      throw new Error('Frozen MVP profile differs from saved quiz answers');
    }
    return row;
  });
}
