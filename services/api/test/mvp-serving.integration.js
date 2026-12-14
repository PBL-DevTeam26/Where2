import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import pg from 'pg';

const database = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(database.hostname)) throw new Error('Use local PostgreSQL for this test');
const name = 'explorexp_mvp_ml_test_' + randomUUID().replaceAll('-', '').slice(0, 12);
database.pathname = '/postgres';
const admin = new pg.Client({ connectionString: database.href });
const python = process.env.MVP_TEST_PYTHON ?? 'python';
const mlDir = fileURLToPath(new URL('../../ml/', import.meta.url));
const webDirectory = process.env.MVP_TEST_WEB_DIR;
let mobileControl;
async function mobilePause(message) {
  if (!webDirectory) return;
  mobileControl ??= createInterface({ input: process.stdin });
  console.log(message);
  await once(mobileControl, 'line');
}
let flask;
let server;
let pool;
let created = false;
await admin.connect();
try {
  await admin.query('CREATE DATABASE ' + name);
  created = true;
  database.pathname = '/' + name;
  process.env.DATABASE_URL = database.href;
  process.env.MVP_PILOT_OPEN = '0';
  process.env.MVP_CATALOG_ENABLED = '1';

  flask = spawn(python, ['-B', '-u', '-c', [
    'from app import app',
    'from werkzeug.serving import make_server',
    "server = make_server('127.0.0.1', 0, app)",
    'print(server.server_port, flush=True)',
    'server.serve_forever()',
  ].join('\n')], { cwd: mlDir, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  const stdout = createInterface({ input: flask.stdout });
  let startupTimer;
  let port;
  try {
    port = await Promise.race([
      once(stdout, 'line').then(([line]) => Number(line)),
      once(flask, 'exit').then(() => { throw new Error('Flask stopped during startup'); }),
      new Promise((_, reject) => {
        startupTimer = setTimeout(() => reject(new Error('Flask startup timeout')), 120000);
      }),
    ]);
  } finally { clearTimeout(startupTimer); }
  assert.ok(Number.isInteger(port) && port > 0);
  process.env.ML_URL = 'http://127.0.0.1:' + port;
  const health = await fetch(process.env.ML_URL + '/health').then(response => response.json());
  assert.equal(health.mode, 'mvp_v2', JSON.stringify(health));
  const { createApp } = await import('../src/app.js');
  ({ pool } = await import('../src/db.js'));
  const { transact } = await import('../src/pilot.js');
  const { initializeDatabase } = await import('../src/migrations.js');
  const { buildProfileV2, pilotDefinitionV2 } = await import('../src/mvp-pilot-v2.js');
  await transact(initializeDatabase);
  const app = createApp();
  if (webDirectory) {
    const { default: express } = await import('express');
    app.use(express.static(resolve(webDirectory)));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(resolve(webDirectory, 'index.html')));
  }
  server = app.listen(webDirectory ? 31341 : 0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;

  async function request(path, user, method = 'GET', body, expected = 200) {
    const response = await fetch(origin + '/api/v1' + path, { method,
      headers: { 'X-Explore-User': user, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const value = await response.json();
    assert.equal(response.status, expected, JSON.stringify(value));
    return value;
  }
  const newUser = async () => (await request('/demo-users', '', 'POST', undefined, 201)).userId;
  const restaurant = await newUser();
  const museum = await newUser();
  const vegetarian = await newUser();
  const noSignals = await newUser();
  const endpoint = '/preference-profile';
  const recommendation = '/recommendations';
  const initial = await request(recommendation, restaurant);
  assert.equal(initial.source, 'mvp_catalog');
  assert.equal(initial.profileStatus, 'incomplete');
  assert.equal(initial.items.length, 50);
  assert.ok(initial.items.every(place => place.matchScore === undefined));

  async function fill(user, choices, onSave) {
    let state = await request(endpoint, user);
    for (let i = 0; i < 4; i++) {
      const step = state.quizzes.find(quiz => !state.completedQuizIds.includes(quiz.id));
      if (!step) break;
      const payload = { answers: step.questions.map(question => ({
        questionId: question.id, optionId: choices[question.id] ?? 'skip',
      })) };
      state = await request(endpoint + '/quizzes/' + step.id, user, 'PUT', payload);
      assert.deepEqual(await request(endpoint + '/quizzes/' + step.id, user, 'PUT', payload), state);
      if (onSave) await onSave(step.id);
    }
    return state.profileStatus;
  }
  assert.equal(await fill(restaurant, { interest_restaurant: '4', interest_museum: '0',
    cuisine_italian: '2', art_modern: '-2', history: '-2' }), 'ready');
  assert.equal(await fill(museum, { interest_restaurant: '0', interest_museum: '4',
    cuisine_italian: '-2', art_modern: '2', history: '1' }), 'ready');
  const compatible = result => assert.ok(result.items.every(place => place.kind !== 'restaurant' ||
    (['offered', 'primary'].includes(place.features.plant_based) && place.dietaryMatch === 'documented_catalog')));
  assert.equal(await fill(vegetarian, { interest_restaurant: '4', plant_based: '2', requires_vegetarian_meal: 'no' },
    async step => {
      if (step === 'restaurant-followup') {
        const partial = await request(recommendation, vegetarian);
        assert.equal(partial.source, 'mvp_catalog');
        assert.equal(partial.profileStatus, 'incomplete');
        compatible(partial);
      }
    }), 'ready');
  assert.equal(await fill(noSignals, {}), 'no_signals');
  assert.equal((await request(recommendation, noSignals)).source, 'mvp_catalog');
  const a = await request(recommendation, restaurant);
  const b = await request(recommendation, museum);
  const c = await request(recommendation, vegetarian);
  for (const result of [a, b, c]) {
    assert.equal(result.source, 'trained_model');
    assert.equal(result.modelVersion, health.mvp_model_version);
    assert.ok(result.items.every((place, i, items) => i === 0 || items[i-1].matchScore > place.matchScore ||
      (items[i-1].matchScore === place.matchScore && items[i-1].id < place.id)));
  }
  assert.notDeepEqual(a.items.slice(0, 5).map(p => p.id), b.items.slice(0, 5).map(p => p.id));
  assert.equal(a.items[0].kind, 'restaurant');
  assert.equal(b.items[0].kind, 'museum');
  compatible(c);
  assert.ok(c.items.length < a.items.length && c.items.some(place => place.kind === 'restaurant'));
  const { rows } = await pool.query(`SELECT
    (SELECT count(*)::int FROM mvp_pilot_participants) AS pilot,
    (SELECT count(*)::int FROM mvp_pilot_assignments) AS assignments,
    (SELECT count(*)::int FROM place_feedback) AS feedback`);
  assert.deepEqual(rows[0], { pilot: 0, assignments: 0, feedback: 0 });

  await mobilePause(`Expo Web with trained model is ready at ${origin}. Press Enter to stop Flask.`);
  const stopped = once(flask, 'exit');
  flask.kill();
  await stopped;
  const fallback = await request(recommendation, restaurant);
  const fallbackDiet = await request(recommendation, vegetarian);
  assert.equal(fallback.source, 'preference_match');
  assert.equal(fallbackDiet.source, 'preference_match');
  compatible(fallbackDiet);
  assert.equal(fallback.modelVersion, undefined);
  const { rows: [saved] } = await pool.query('SELECT quiz_answers FROM mvp_preference_profiles WHERE user_id=$1', [restaurant]);
  const payload = { profile: buildProfileV2(pilotDefinitionV2, saved.quiz_answers), places: fallback.items };
  const expected = JSON.parse(execFileSync(python, ['-B', '-c', [
    'import json, sys',
    'from preference_match import preference_match_score',
    'data = json.load(sys.stdin)',
    "print(json.dumps([preference_match_score(data['profile'], p['features'], p['kind']) for p in data['places']]))",
  ].join('\n')], { input: JSON.stringify(payload), cwd: mlDir, encoding: 'utf8', windowsHide: true }));
  assert.deepEqual(fallback.items.map(place => place.matchScore), expected);
  console.log(JSON.stringify({ modelVersion: a.modelVersion, independentProfiles: true, dietaryCandidates: c.items.length,
    italianProfile: a.items.slice(0, 5).map(({ name }) => name), museumProfile: b.items.slice(0, 5).map(({ name }) => name),
    fallback: fallback.source, baselineParityPlaces: expected.length }, null, 2));
  await mobilePause('Expo Web with fallback is ready. Press Enter to clean up.');
} finally {
  mobileControl?.close();
  if (flask?.exitCode === null && flask.signalCode === null) flask.kill();
  if (server) await new Promise(resolve => server.close(resolve));
  if (pool) await pool.end();
  if (created) await admin.query('DROP DATABASE ' + name);
  await admin.end();
}
