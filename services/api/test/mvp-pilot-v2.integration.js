
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, unlink, writeFile, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import 'dotenv/config';
import pg from 'pg';

const url = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Use local PostgreSQL for the isolated V2 test');
const target = 'explorexp_mvp_v2_test_' + randomUUID().replaceAll('-', '').slice(0, 12);
url.pathname = '/postgres';
const admin = new pg.Client({ connectionString: url.href });
await admin.connect();
try {
  await admin.query('CREATE DATABASE ' + target);
  url.pathname = '/' + target;
  process.env.DATABASE_URL = url.href;
  process.env.MVP_PILOT_OPEN = '1';
  process.env.MVP_CATALOG_ENABLED = '1';
  const { pool } = await import('../src/db.js');
  const { createApp } = await import('../src/app.js');
  const { transact } = await import('../src/pilot.js');
  const { fileDigest, sealMvpCatalog } = await import('../src/mvp-catalog.js');
  const { prepareMvpPilot, prepareMvpPilotV2, exportMvpFeedback } = await import('../src/mvp-pilot-data.js');
  const { MVP_PILOT_V2, pilotDefinitionV2 } = await import('../src/mvp-pilot-v2.js');
  let server;
  try {
    assert.equal((await pool.query('SELECT current_database()')).rows[0].current_database, target);
    const migrations = new URL('../../../database/migrations/', import.meta.url);
    for (const file of (await readdir(migrations)).filter(file => file.endsWith('.sql')).sort()) {
      await pool.query(await readFile(new URL(file, migrations), 'utf8'));
    }
    const migration = new URL('006_mvp_pilot_v2.sql', migrations);
    await pool.query(await readFile(migration, 'utf8'));
    const bytes = await readFile(new URL('../../../database/seeds/mvp-catalog-v1.json', import.meta.url));
    const v1 = JSON.parse(bytes);
    const v2 = JSON.parse(await readFile(new URL('../../../database/seeds/mvp-catalog-v2.json', import.meta.url)));
    const ids = new Map(v2.places.map(place => [place.name, place.placeId]));
    await transact(async db => {
      for (const place of v1.places) {
        await db.query(`INSERT INTO places(id,source,source_id,name,kind,latitude,longitude,description,mvp_only)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true)`,
        [ids.get(place.name), place.source, place.sourceId, place.name, place.kind, place.latitude, place.longitude, place.description]);
      }
      await sealMvpCatalog(db, v1, fileDigest(bytes));
      await db.query('UPDATE mvp_catalog_state SET version=$1 WHERE singleton', [v1.version]);
      await prepareMvpPilot(db);
    });

    server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
    const pilot = '/mvp-pilot';
    const request = async (path, user, method = 'GET', body, expected = 200) => {
      const response = await fetch(base + path, { method, headers: { 'X-Explore-User': user, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body) });
      const result = await response.json();
      assert.equal(response.status, expected, path + ' ' + JSON.stringify(result));
      return result;
    };
    const newUser = async () => (await request('/demo-users', '', 'POST', {}, 201)).userId;
    const consent = (user, version) => request(pilot + '/consent', user, 'POST', { accepted: true, version });
    const answer = (user, quiz, choices, expected = 200) => request(pilot + '/quizzes/' + quiz.id, user, 'PUT', {
      answers: quiz.questions.map(question => ({ questionId: question.id, optionId: choices[question.id] ?? '0' })),
    }, expected);
    const v1User = await newUser();
    const previous = await consent(v1User, 'mvp-pilot-v1');
    assert.equal(previous.quizzes.length, 4);

    const first = await transact(prepareMvpPilotV2);
    const second = await transact(prepareMvpPilotV2);
    assert.deepEqual([first.catalogInserted, first.inserted, second.catalogInserted, second.inserted], [true, true, false, false]);
    const catalogs = await pool.query('SELECT version,count(*)::int AS places FROM pilot_places GROUP BY version ORDER BY version');
    assert.deepEqual(catalogs.rows, [{version:'mvp-catalog-v1',places:50}, {version:'mvp-catalog-v2',places:50}]);
    assert.deepEqual(await request(pilot, v1User), previous);
    const legacy = previous.quizzes[0];
    const v1Progress = await answer(v1User, legacy, Object.fromEntries(legacy.questions.map(q=>[q.id,'neutral'])));
    assert.deepEqual(v1Progress.completedQuizIds, [legacy.id]);

    const user = await newUser();
    assert.equal((await request(pilot, user)).version, MVP_PILOT_V2);
    const enrolled = await Promise.all([consent(user, MVP_PILOT_V2), consent(user, MVP_PILOT_V2)]);
    let state = enrolled[0];
    assert.deepEqual(state, enrolled[1]);
    const assignments = await pool.query('SELECT place_id FROM mvp_pilot_assignments WHERE user_id=$1 ORDER BY position', [user]);
    const expectedPlaces = pilotDefinitionV2.assignments.P01;
    assert.deepEqual(assignments.rows.map(row=>row.place_id), expectedPlaces);
    await request(pilot + '/ratings/1', user, 'PUT', { response:'rated', rating:5 }, 409);

    const firstQuiz = state.quizzes.at(-1);
    assert.equal(firstQuiz.questions.length, 9);
    state = await answer(user, firstQuiz, { plant_based:'2', cuisine_indian:'2', cuisine_japanese_inspired:'unknown', cuisine_french:'skip' });
    assert.equal(state.quizzes.at(-1).questions[0].id, 'requires_vegetarian_meal');
    assert.equal(state.nextPlace, undefined);
    state = await answer(user, state.quizzes.at(-1), { requires_vegetarian_meal:'no' });
    assert.equal(state.quizzes.at(-1).questions.length, 6);
    state = await answer(user, state.quizzes.at(-1), { history:'2', science:'2' });
    assert.deepEqual(state.quizzes.at(-1).questions[0].options.map(option=>option.id), ['history','science','equal']);
    assert.equal(state.nextPlace, undefined);
    const finalQuiz = state.quizzes.at(-1);
    state = await answer(user, finalQuiz, { priority_museum:'history' });
    await answer(user, finalQuiz, { priority_museum:'science' }, 409);
    assert.equal(state.nextPlace.id, expectedPlaces[0]);
    assert.equal(state.nextPlace.contractVersion, 'mvp-features-v2');
    assert.ok(state.nextPlace.visitDetails.history);
    let restaurants = 0;
    for (let position = 1; position <= 15; position++) {
      const place = state.nextPlace;
      assert.equal(place.id, expectedPlaces[position-1]);
      if (place.kind === 'restaurant') {
        restaurants++;
        assert.equal(place.dietaryMatch, 'unconfirmed');
        assert.equal(Object.hasOwn(place.features, 'history'), false);
      } else {
        assert.equal(Object.hasOwn(place.features, 'cuisine_asian'), false);
      }
      const body = position === 2 ? {response:'unknown'} : position === 3 ? {response:'skip'} :
        {response:'rated',rating:position % 5 + 1};
      state = await request(pilot + '/ratings/' + position, user, 'PUT', body);
      if (position === 1) {
        assert.deepEqual(await request(pilot + '/ratings/1', user, 'PUT', body), state);
        await request(pilot + '/ratings/1', user, 'PUT', {response:'rated',rating:5}, 409);
      }
    }
    assert.equal(restaurants, 8);
    assert.equal(state.answered, 15);
    assert.equal(state.nextPlace, null);
    const reflection = await request(pilot + '/reflection', user, 'PUT', { placeId:state.reflection.choices[0].id, note:'Syntetisk testkommentar' });
    assert.equal(reflection.reflection.saved, true);
    assert.deepEqual(await exportMvpFeedback(pool), []);
    const exported = await exportMvpFeedback(pool, MVP_PILOT_V2);
    assert.equal(exported.length, 13);
    assert.equal(exported[0].rating, 2);
    assert.equal(exported[0].quiz_version, 'mvp-quiz-v2');
    assert.equal(exported[0].encoder_version, 'mvp-encoder-v2');
    assert.equal(exported[0].catalog_version, 'mvp-catalog-v2');
    assert.equal(exported[0].profile_snapshot.answerStatuses.cuisine_japanese_inspired, 'unknown');
    assert.equal(exported[0].profile_snapshot.answerStatuses.cuisine_french, 'skip');
    assert.equal(exported[0].preferences.cuisine_italian, 0);
    assert.ok(exported.every(row=>row.profile_as_of < row.rated_at && !Object.hasOwn(row,'note')));
    assert.deepEqual((await pool.query('SELECT response FROM mvp_pilot_assignments WHERE user_id=$1 AND position IN (2,3) ORDER BY position', [user])).rows,
      [{response:'unknown'},{response:'skip'}]);

    if (process.env.MVP_V2_TEST_PYTHON) {
      const directory = await mkdtemp(join(tmpdir(), 'explorexp-v2-test-'));
      const path = join(directory, 'ratings.json');
      try {
        await writeFile(path, JSON.stringify(exported), 'utf8');
        execFileSync(process.env.MVP_V2_TEST_PYTHON, ['-B', '../ml/validate_mvp_export.py', path], { stdio:'inherit' });
      } finally {
        await unlink(path);
        await rmdir(directory);
      }
    }
    process.env.MVP_PILOT_OPEN = '0';
    await request(pilot, user, 'GET', undefined, 503);
    console.log('V2: idempotent import (2 runs), V1 resume, 8+7 assignments, locked quiz, 15 responses and 13 exported ratings.');
  } finally {
    if (server) await new Promise(resolve=>server.close(resolve));
    await pool.end();
    await admin.query('DROP DATABASE ' + target);
  }
} finally {
  await admin.end();
}
