import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildProfile, pilotDefinition, positiveCodes, quizAnswers, selectMvpPilotPlaces,
  validateMvpPilotDefinition, vectorKey } from '../src/mvp-pilot-domain.js';

test('quiz contract maps every documented feature and rejects partial or duplicate answers', () => {
  assert.equal(validateMvpPilotDefinition().questions, 12);
  const quiz = pilotDefinition.quizzes[0];
  const answers = quiz.questions.map(question => ({ questionId: question.id, optionId: 'neutral' }));
  assert.deepEqual(Object.values(quizAnswers(quiz, answers)), Array(answers.length).fill('neutral'));
  assert.equal(quizAnswers(quiz, answers.slice(1)), null);
  assert.equal(quizAnswers(quiz, [...answers.slice(1), answers[1]]), null);
});

test('duplicate observation keys contribute once, with neutral distinct from unknown', () => {
  const [first] = pilotDefinition.quizzes[0].questions;
  const quizzes = [
    { id: 'original', questions: [first, { ...first, id: 'independent', key: 'other' }] },
    { id: 'new', questions: [{ ...first, id: 'reworded' }] },
  ];
  const recorded = { original: { [first.id]: 'avoid', independent: 'prefer' }, new: { reworded: 'neutral' } };
  assert.deepEqual(buildProfile(quizzes, recorded), { [first.feature]: 0.5 });
  assert.deepEqual(buildProfile(quizzes, { new: { reworded: 'neutral' } }), { [first.feature]: 0 });
  assert.deepEqual(buildProfile(quizzes, { new: { reworded: 'unknown' } }), {});
  assert.deepEqual(buildProfile(quizzes, { ...recorded, new: { reworded: 'unknown' } }), { [first.feature]: 0 });
});

test('ten sequential test assignments have full coverage, overlap and fifteen distinct vectors each', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../../database/seeds/mvp-catalog-v1.json', import.meta.url)));
  const places = manifest.places.map(place => ({ ...place, place_id: place.source + ':' + place.sourceId }));
  const counts = new Map();
  for (let i = 1; i <= 10; i++) {
    const id = 'readiness-' + i;
    const selected = selectMvpPilotPlaces(places, id, counts);
    assert.deepEqual(selectMvpPilotPlaces([...places].reverse(), id, counts), selected);
    assert.equal(new Set(selected.map(place => place.place_id)).size, 15);
    assert.equal(new Set(selected.map(place => place.kind + vectorKey(place))).size, 15);
    assert.deepEqual([selected.filter(place => place.kind === 'restaurant').length, selected.filter(place => place.kind === 'museum').length], [8,7]);
    assert.equal(new Set(selected.flatMap(positiveCodes)).size, 12);
    assert(selected.some(place => place.name === pilotDefinition.anchors.restaurant));
    assert(selected.some(place => place.name === pilotDefinition.anchors.museum));
    for (const place of selected) counts.set(place.place_id, (counts.get(place.place_id) ?? 0) + 1);
  }
  assert.equal(counts.size, 50);
});
