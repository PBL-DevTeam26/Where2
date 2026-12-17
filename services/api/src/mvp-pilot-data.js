import { isDeepStrictEqual } from 'node:util';
import { MVP_CATALOG, MVP_CATALOG_V2, MVP_CATALOG_V23, readMvpCatalog } from './mvp-catalog.js';
import { prepareMvpCatalogV23 } from './mvp-catalog-bootstrap.js';
import { buildProfile, MVP_PILOT, pilotDefinition, quizAnswers, selectMvpPilotPlaces,
  validateMvpPilotDefinition } from './mvp-pilot-domain.js';
import { buildProfileV2, MVP_PILOT_V2, MVP_PILOT_V23, ORDINAL_PILOTS, pilotDefinitionV2, pilotDefinitionV23,
  quizStepsV2, validateAssignments } from './mvp-pilot-v2.js';

async function sealRun(db, version, specification, catalogSha256) {
  const definition = { ...specification, catalogSha256 };
  const inserted = await db.query(`INSERT INTO mvp_pilot_runs(version,catalog_version,definition)
    VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [version, definition.catalogVersion, definition]);
  const { rows: [run] } = await db.query('SELECT catalog_version,definition FROM mvp_pilot_runs WHERE version=$1', [version]);
  if (run?.catalog_version !== definition.catalogVersion || !isDeepStrictEqual(run.definition, definition)) {
    throw new Error('Pilot run differs from the locked definition: ' + version);
  }
  return Boolean(inserted.rowCount);
}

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

export async function prepareMvpPilotV2(db) {
  const catalog = await prepareMvpCatalogV23(db);
  const original = await readMvpCatalog(db, MVP_CATALOG_V2);
  const followup = await readMvpCatalog(db, MVP_CATALOG_V23);
  validateAssignments(pilotDefinitionV2, original.rows);
  validateAssignments(pilotDefinitionV23, followup.rows);
  const inserted = await sealRun(db, MVP_PILOT_V2, pilotDefinitionV2, original.sha256);
  const followupInserted = await sealRun(db, MVP_PILOT_V23, pilotDefinitionV23, followup.sha256);
  return { version: MVP_PILOT_V2, ...catalog, inserted, followupInserted };
}

export async function readMvpPilot(db, lock = false, userId = null) {
  const { rows: [run] } = await db.query(`SELECT r.* FROM mvp_pilot_runs r
    JOIN pilot_versions c ON c.id=r.catalog_version
    CROSS JOIN mvp_catalog_state s
    CROSS JOIN LATERAL (SELECT EXISTS (
      SELECT FROM mvp_pilot_participants p WHERE p.version=r.version AND p.user_id=$2) AS enrolled,
      r.version=$3 AND s.version=$4 AND
        (SELECT count(*) FROM mvp_pilot_participants p WHERE p.version=r.version AND p.slot IS NOT NULL) < $5
        AS original_slot_open) choice
    WHERE s.singleton AND r.version=ANY($1) AND c.definition->>'sha256'=r.definition->>'catalogSha256'
      AND (choice.enrolled OR choice.original_slot_open OR r.catalog_version=s.version)
    ORDER BY choice.enrolled DESC, choice.original_slot_open DESC, r.version
    LIMIT 1 ${lock ? 'FOR UPDATE OF r' : ''}`, [[MVP_PILOT, ...ORDINAL_PILOTS], userId, MVP_PILOT_V2,
    MVP_CATALOG_V23, Object.keys(pilotDefinitionV2.assignments).length]);
  return run;
}

function reconstructProfile(quizzes, recorded) {
  for (const quiz of quizzes) {
    const raw = Object.entries(recorded[quiz.id] ?? {}).map(([questionId, optionId]) => ({ questionId, optionId }));
    if (!quizAnswers(quiz, raw)) throw new Error('Export contains incomplete or invalid saved quiz answers');
  }
  return buildProfile(quizzes, recorded);
}

export async function exportMvpFeedback(db, version = MVP_PILOT) {
  const versions = Array.isArray(version) ? version : [version];
  const v2 = versions.every(id => ORDINAL_PILOTS.includes(id));
  if (!versions.length || (!v2 && (versions.length !== 1 || versions[0] !== MVP_PILOT))) {
    throw new Error('Select only compatible MVP pilot versions');
  }
  const { rows } = await db.query(`SELECT a.user_id,a.place_id,p.kind,${v2 ? 'a.rating AS label' : "a.response='yes' AS label"},
    a.preferences,p.features AS place_features,p.name AS place_name,a.version AS pilot_version,
    a.catalog_version,a.position,
    r.definition->>'quizVersion' AS quiz_version,r.definition->>'profileVersion' AS profile_version,
    r.definition->>'contractVersion' AS contract_version,r.definition->>'encoderVersion' AS encoder_version,
    (r.definition->>'round')::int AS round,
    to_char(a.profile_as_of AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS profile_as_of,
    to_char(a.rated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS rated_at,
    u.quiz_answers,r.definition AS run_definition
    FROM mvp_pilot_assignments a JOIN mvp_pilot_runs r USING (version,catalog_version)
    JOIN mvp_pilot_participants u USING (version,user_id)
    JOIN pilot_places p ON (p.version,p.place_id)=(a.catalog_version,a.place_id)
    WHERE a.version=ANY($1) AND a.response=ANY($2) ORDER BY a.version,a.user_id,a.position`,
  [versions, v2 ? ['rated'] : ['yes', 'no']]);
  return rows.map(({ quiz_answers, run_definition, ...row }) => {
    const reconstructed = v2 ? buildProfileV2(run_definition, quiz_answers) : reconstructProfile(run_definition.quizzes, quiz_answers);
    if (v2 && (quizStepsV2(run_definition, quiz_answers).length !== Object.keys(quiz_answers).length ||
        !Number.isInteger(row.label) || row.label < 1 || row.label > 5)) throw new Error('Invalid V2 rating or quiz snapshot');
    if (!isDeepStrictEqual(reconstructed, row.preferences)) {
      throw new Error('Frozen MVP profile differs from saved quiz answers');
    }
    return v2 ? { ...row, rating: row.label, profile_snapshot: row.preferences, preferences: row.preferences.features } : row;
  });
}
