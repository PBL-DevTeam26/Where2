
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, unlink, writeFile, rmdir } from 'node:fs/promises';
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
  delete process.env.MVP_PILOT_OPEN;
  delete process.env.MVP_CATALOG_ENABLED;
  const { pool } = await import('../src/db.js');
  const { createApp } = await import('../src/app.js');
  const { transact } = await import('../src/pilot.js');
  const { prepareMvpPilot, exportMvpFeedback } = await import('../src/mvp-pilot-data.js');
  const { initializeDatabase } = await import('../src/migrations.js');
  const { MVP_CATALOG_V2, MVP_CATALOG_V23, readMvpCatalog } = await import('../src/mvp-catalog.js');
  const { MVP_PILOT_V2, pilotDefinitionV2 } = await import('../src/mvp-pilot-v2.js');
  let server;
  try {
    assert.equal((await pool.query('SELECT current_database()')).rows[0].current_database, target);
    const first = await transact(initializeDatabase);
    const seeded = await pool.query('SELECT count(*)::int AS places FROM places');
    assert.equal(seeded.rows[0].places, 50);
    await transact(async db => {
      await db.query("UPDATE mvp_catalog_state SET version='mvp-catalog-v1' WHERE singleton");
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

    const second = await transact(initializeDatabase);
    assert.deepEqual([first.catalogInserted, first.inserted, second.catalogInserted, second.inserted], [true, true, false, false]);
    const catalogs = await pool.query('SELECT version,count(*)::int AS places FROM pilot_places GROUP BY version ORDER BY version');
    assert.deepEqual(catalogs.rows, [
      {version:'mvp-catalog-v1',places:50}, {version:MVP_CATALOG_V2,places:50}, {version:MVP_CATALOG_V23,places:50},
    ]);
    assert.deepEqual(await request(pilot, v1User), previous);
    const legacy = previous.quizzes[0];
    const v1Progress = await answer(v1User, legacy, Object.fromEntries(legacy.questions.map(q=>[q.id,'neutral'])));
    assert.deepEqual(v1Progress.completedQuizIds, [legacy.id]);

    const user = await newUser();
    assert.equal((await request(pilot, user)).version, MVP_PILOT_V2);
    const places = await request('/places', user);
    assert.equal(places.length, 50);
    assert.ok(places.every(place => place.contractVersion === 'mvp-features-v2'));
    const recommendations = await request('/recommendations', user);
    assert.equal(recommendations.catalogVersion, MVP_CATALOG_V23);
    assert.deepEqual(recommendations.items, places);
    const { rows: historicPlaces } = await readMvpCatalog(pool, MVP_CATALOG_V2);
    const { rows: examPlaces, audit } = await readMvpCatalog(pool, MVP_CATALOG_V23);
    assert.deepEqual(audit.errors, []);
    assert.deepEqual(examPlaces.map(row => row.place_id), historicPlaces.map(row => row.place_id));
    assert.deepEqual(examPlaces.map(({ mvp_snapshot: { placeId, ...snapshot } }) => snapshot),
      historicPlaces.map(row => row.mvp_snapshot));
    const counts = { primary: 0, offered: 0, absent: 0, unknown: 0 };
    for (const { features } of examPlaces) {
      for (const status of Object.values(features)) counts[status]++;
    }
    assert.deepEqual(counts, { primary: 53, offered: 77, absent: 189, unknown: 6 });
    const aamanns = examPlaces.find(row => row.name === 'Aamanns 1921');
    assert.equal(aamanns.features.cuisine_italian, 'absent');
    assert.equal(aamanns.evidence.cuisine_italian.to, 'absent');
    assert.match(aamanns.evidence.cuisine_italian.detail, /ravioli-forret/);
    const amalfi = examPlaces.find(row => row.name === 'Amalfi');
    assert.equal(amalfi.evidence.cuisine_french.confidence, 'low');
    assert.equal(amalfi.evidence.cuisine_french.extrapolated, true);
    assert.equal(amalfi.evidence.cuisine_french.reviewRequiredBy, '2027-01-18');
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

    await pool.query('UPDATE mvp_catalog_state SET version=$1 WHERE singleton', [MVP_CATALOG_V2]);
    const reactivated = await transact(initializeDatabase);
    assert.deepEqual(reactivated, second);
    assert.equal((await request('/recommendations', user)).catalogVersion, MVP_CATALOG_V23);
    assert.deepEqual(await exportMvpFeedback(pool, MVP_PILOT_V2), exported);
    assert.deepEqual(await request(pilot, user), reflection);
    assert.deepEqual((await pool.query('SELECT count(*)::int AS places FROM places')).rows, seeded.rows);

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
    console.log('V2.3: idempotent activation and 325 active features. V2: 15 responses and 13 unchanged historical export rows. V1 resume verified.');
  } finally {
    if (server) await new Promise(resolve=>server.close(resolve));
    await pool.end();
    await admin.query('DROP DATABASE ' + target);
  }
} finally {
  await admin.end();
}
