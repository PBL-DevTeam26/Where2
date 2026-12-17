import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import 'dotenv/config';

const target = process.env.MVP_COPY_DB ?? '';
const url = new URL(process.env.DATABASE_URL);
if (!/^explorexp_mvp_copy_[a-f0-9]+$/.test(target) || !['localhost', '127.0.0.1'].includes(url.hostname)) {
  throw new Error('Use a verified disposable copy of the local Docker database');
}
url.pathname = '/' + target;
process.env.DATABASE_URL = url.href;
const settings = { mvpPilotOpen: false };
const { pool } = await import('../src/db.js');
const { createHistoricalApp } = await import('./fixtures/historical-app.js');
const { exportMvpFeedback, prepareMvpPilot } = await import('../src/mvp-pilot-data.js');
const { MVP_PILOT, positiveCodes, vectorKey } = await import('../src/mvp-pilot-domain.js');
const { transact } = await import('../src/db.js');
const migrations = await Promise.all(['005_mvp_pilot.sql', '006_mvp_pilot_v2.sql'].map(file =>
  readFile(new URL('../../../database/migrations/' + file, import.meta.url), 'utf8')));
const fingerprint = async () => {
  const results = [];
  for (const table of ['pilot_versions','pilot_places','pilot_participants','pilot_assignments','pilot1_feedback_archive',
    'user_answers','user_preferences','place_feedback','mvp_catalog_state']) {
    const { rows: [row] } = await pool.query(`SELECT count(*)::int, md5(string_agg(to_jsonb(t)::text, '' ORDER BY to_jsonb(t)::text))
      FROM ${table} t`);
    results.push(row);
  }
  return results;
};

assert.equal((await pool.query('SELECT current_database()')).rows[0].current_database, target);
const server = createHistoricalApp(settings).listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
const request = async (path, user, method = 'GET', body, expected = 200) => {
  const response = await fetch(base + path, { method, headers: { 'X-Explore-User': user, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json();
  assert.equal(response.status, expected, path + ' ' + JSON.stringify(data));
  return data;
};
const pilot = '/mvp-pilot';
const consent = { accepted: true, version: MVP_PILOT };
const demo = '00000000-0000-4000-8000-000000000001';

try {
  const legacy = await fingerprint();
  assert.equal(legacy[4].count, 75);
  for (const migration of [...migrations, ...migrations]) await pool.query(migration);
  assert.equal((await transact(prepareMvpPilot)).inserted, true);
  assert.equal((await transact(prepareMvpPilot)).inserted, false);
  assert.deepEqual(await exportMvpFeedback(pool), []);
  await request(pilot, demo, 'GET', undefined, 503);
  await request(pilot + '/consent', demo, 'POST', consent, 503);
  settings.mvpPilotOpen = true;
  const people = [];
  for (let i = 0; i < 10; i++) {
    const { userId } = await request('/demo-users', demo, 'POST', {}, 201);
    if (i === 0) await request(pilot + '/ratings/1', userId, 'PUT', { response: 'yes' }, 409);
    const enrolled = await Promise.all([1, 2].map(() => request(pilot + '/consent', userId, 'POST', consent)));
    assert.deepEqual(enrolled[0], enrolled[1]);
    assert.equal(enrolled[0].nextPlace, undefined);
    people.push(userId);
  }
  const { rows: assigned } = await pool.query(`SELECT a.user_id,a.position,a.place_id,p.kind,p.name,p.features
    FROM mvp_pilot_assignments a JOIN pilot_places p ON (p.version,p.place_id)=(a.catalog_version,a.place_id)`);
  assert.equal(assigned.length, 150);
  for (const id of people) {
    const own = assigned.filter(place => place.user_id === id);
    assert.equal(new Set(own.map(place => place.place_id)).size, 15);
    assert.equal(new Set(own.map(place => place.kind + vectorKey(place))).size, 15);
    assert.deepEqual([own.filter(place => place.kind === 'restaurant').length, own.filter(place => place.kind === 'museum').length], [8,7]);
    assert.equal(new Set(own.flatMap(positiveCodes)).size, 12);
    assert(own.some(place => place.name === 'Schønnemann') && own.some(place => place.name === 'Experimentarium'));
  }

  await request(pilot + '/ratings/1', people[0], 'PUT', { response: 'yes' }, 409);
  for (let i = 0; i < 3; i++) {
    const user = people[i];
    let saved = await request(pilot, user);
    const quizzes = saved.quizzes;
    assert.equal(quizzes.flatMap(quiz => quiz.questions).length, 12);
    assert.equal(quizzes[0].questions[0].options[0].value, undefined);
    for (const [index, quiz] of quizzes.entries()) {
      const answers = quiz.questions.map((question, j) => ({ questionId: question.id,
        optionId: i === 1 ? 'unknown' : i === 2 ? 'neutral' : ['prefer','avoid','neutral','unknown'][j % 4] }));
      const route = pilot + '/quizzes/' + quiz.id;
      if (i === 0 && index === 0) await request(route, user, 'PUT', { answers: [] }, 400);
      saved = await request(route, user, 'PUT', { answers });
      assert.deepEqual(await request(route, user, 'PUT', { answers }), saved);
      if (i === 0 && index === 0) {
        await request(route, user, 'PUT', { answers: answers.map(a => ({ ...a, optionId: 'unknown' })) }, 409);
        assert.deepEqual(await request(pilot, user), saved);
      }
    }
    assert(saved.nextPlace.description.length > 90);
    assert(saved.nextPlace.raw_tags['addr:street']);
    assert.equal(saved.nextPlace.features, undefined);
    assert.equal(saved.nextPlace.matchScore, undefined);
    if (i === 0) {
      assert.equal(saved.preferences.cuisine_asian, 1);
      assert.equal(saved.preferences.cuisine_italian, -1);
      assert.equal(saved.preferences.cuisine_danish_nordic, 0);
      assert.equal(Object.hasOwn(saved.preferences, 'cuisine_french'), false);
    }
    if (i === 1) assert.deepEqual(saved.preferences, {});
    if (i === 2) assert.equal(Object.values(saved.preferences).filter(v => v === 0).length, 12);
    await request(pilot + '/ratings/2', user, 'PUT', { response: 'yes' }, 409);
    const rating = (position, response, expected = 200) =>
      request(pilot + '/ratings/' + position, user, 'PUT', { response }, expected);
    const results = await Promise.all([rating(1, 'yes'), rating(1, 'yes')]);
    assert.deepEqual(results[0], results[1]);
    assert.equal(results[0].nextPlace.position, 2);
    await rating(1, 'no', 409);
    await rating(2, 'skip');
    assert.equal((await request(pilot, user)).nextPlace.position, 3);
    await rating(3, 'no');
    if (i === 0) {
      for (let position = 4; position <= 15; position++) saved = await rating(position, 'skip');
      assert.equal(saved.nextPlace, null);
      assert.equal(saved.answered, 15);
    }
  }
  await assert.rejects(pool.query('UPDATE mvp_pilot_runs SET definition=definition'), /immutable/);
  await assert.rejects(pool.query('DELETE FROM mvp_pilot_assignments WHERE user_id=$1 AND position=1', [people[0]]), /immutable/);
  await assert.rejects(pool.query(`UPDATE mvp_pilot_assignments SET response='skip' WHERE user_id=$1 AND position=1`, [people[0]]), /immutable/);
  await assert.rejects(pool.query(`UPDATE mvp_pilot_participants SET preferences='{}' WHERE user_id=$1`, [people[0]]), /immutable/);
  await assert.rejects(pool.query(`UPDATE mvp_pilot_assignments SET response='yes',rated_at=clock_timestamp(),
    preferences='{}',profile_as_of=clock_timestamp() - interval '1 second' WHERE user_id=$1 AND position=4`, [people[2]]), /frozen pre-label/);
  const rows = await exportMvpFeedback(pool);
  assert.equal(rows.length, 6);
  assert.equal(rows.filter(row => row.label).length, 3);
  assert.equal(rows.filter(row => !row.label).length, 3);
  assert.deepEqual(rows, await exportMvpFeedback(pool));
  assert(rows.every(row => row.profile_as_of < row.rated_at && row.position !== 2));
  assert.deepEqual(await fingerprint(), legacy);
  settings.mvpPilotOpen = false;
  await request(pilot, people[0], 'GET', undefined, 503);
  // Explicit test-only export is kept under the ignored artifacts directory.
  if (process.env.MVP_COPY_EXPORT === '1') {
    await writeFile(new URL('../../ml/artifacts/mvp-pilot-copy-test.json', import.meta.url), JSON.stringify(rows, null, 2));
  }
  console.log(JSON.stringify({ participants: people.length, assignments: assigned.length,
    exposedPlaces: new Set(assigned.map(place => place.place_id)).size, labels: rows.length, positive: 3, negative: 3,
    historicalRatings: legacy[4].count, closed: true }));
} finally {
  await new Promise(resolve => server.close(resolve));
  await pool.end();
}
