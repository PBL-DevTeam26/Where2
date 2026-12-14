import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contractV2, MVP_CATALOG_V23 } from '../src/mvp-catalog.js';
import { pilotDefinitionV2, quizStepsV2 } from '../src/mvp-pilot-v2.js';
import { rankMvpCatalog } from '../src/mvp-recommendations.js';

const catalog = { version: MVP_CATALOG_V23, items: [
  { id: 'b', kind: 'restaurant', features: { cuisine_italian: 'primary', plant_based: 'offered' } },
  { id: 'c', kind: 'restaurant', features: { cuisine_italian: 'primary', plant_based: 'unknown' } },
  { id: 'a', kind: 'museum', features: { art_modern: 'primary' } },
].map(item => ({ ...item, contractVersion: contractV2.version })) };

function dbWithProfile(choices) {
  const recorded = {};
  for (;;) {
    const step = quizStepsV2(pilotDefinitionV2, recorded).find(quiz => !Object.hasOwn(recorded, quiz.id));
    if (!step) break;
    recorded[step.id] = Object.fromEntries(step.questions.map(question => [question.id, choices[question.id] ?? 'skip']));
  }
  return { query: async () => ({ rows: [{ quiz_answers: recorded }] }) };
}

function response(scores) {
  return { ok: true, json: async () => ({
    source: 'trained_model', model_version: 'test-model', catalog_version: catalog.version,
    contract_version: contractV2.version, encoder_version: contractV2.encoder, scores,
  }) };
}

test('ML scores determine descending order, using stable place IDs for ties', async t => {
  t.mock.method(globalThis, 'fetch', async () => response([
    { id: 'b', score: 0.6 }, { id: 'c', score: 0.8 }, { id: 'a', score: 0.6 },
  ]));
  const db = dbWithProfile({ interest_restaurant: '4', cuisine_italian: '2' });
  const result = await rankMvpCatalog(db, 'test-user', catalog);
  assert.equal(result.source, 'trained_model');
  assert.deepEqual(result.items.map(place => place.id), ['c', 'a', 'b']);
});

test('partial ML replies fall back for the entire batch after applying explicit dietary requirements', async t => {
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    const body = JSON.parse(request.body);
    assert.deepEqual(body.places.map(place => place.id), ['b', 'a']);
    return response([{ id: 'b', score: 0.4 }]);
  });
  const db = dbWithProfile({ interest_restaurant: '4', plant_based: '2', requires_vegetarian_meal: 'no' });
  const result = await rankMvpCatalog(db, 'test-user', catalog);
  assert.equal(result.source, 'preference_match');
  assert.equal(result.modelVersion, undefined);
  assert.deepEqual(result.items.map(place => place.id), ['b', 'a']);
  assert.equal(result.items[0].dietaryMatch, 'documented_catalog');
  assert.equal(result.items[1].dietaryMatch, undefined);
});

test('no preference signal skips the scoring service', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected ML call'); });
  const result = await rankMvpCatalog(dbWithProfile({}), 'test-user', catalog);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(result.profileStatus, 'no_signals');
  assert.equal(result.source, 'mvp_catalog');
  assert.deepEqual(result.items, catalog.items);
});
