import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { buildProfileV2, quizDefinitionV2, quizStepsV2 } from '../src/mvp-quiz-v2.js';

test('MVP quiz matches the published v2.3 pilot questions, branches and profiles', () => {
  const fixtures = [
    { interest_restaurant: '4', interest_museum: '0', cuisine_italian: '2', art_modern: '-2', history: '-2' },
    { interest_restaurant: '0', interest_museum: '4', cuisine_italian: '-2', art_modern: '2', history: '1' },
    { interest_restaurant: '4', plant_based: '2', requires_vegetarian_meal: 'no' },
    {},
    { plant_based: 'unknown', cuisine_italian: '2', cuisine_japanese_inspired: '2', priority_restaurant: 'equal',
      history: '2', art_modern: '2', priority_museum: 'history', science: '0' },
  ];
  const cases = fixtures.map(choices => {
    const recorded = {};
    const history = [];
    while (true) {
      const steps = quizStepsV2(quizDefinitionV2, recorded);
      history.push(steps);
      const step = steps.find(item => !Object.hasOwn(recorded, item.id));
      if (!step) break;
      assert.equal(buildProfileV2(quizDefinitionV2, recorded), null);
      recorded[step.id] = Object.fromEntries(step.questions.map(question => {
        const answer = choices[question.id] ?? 'skip';
        assert.ok(question.options.some(option => option.id === answer), question.id);
        return [question.id, answer];
      }));
    }
    return { history, profile: buildProfileV2(quizDefinitionV2, recorded) };
  });
  // Generated from pilotDefinitionV23 at 87f72af before the quiz was extracted.
  const digest = createHash('sha256').update(JSON.stringify(cases)).digest('hex');
  assert.equal(digest, '40b4e55bdb78fa999b162573d2a8ff69d64ca8fed3da93ca6f1c4deb73a6ca6f');
});
