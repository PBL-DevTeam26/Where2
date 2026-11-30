import { createHash } from 'node:crypto';
import { contract, MVP_CATALOG } from './mvp-catalog.js';
import { QUOTAS, TOTAL, quizAnswers } from './pilot-domain.js';

export { QUOTAS, TOTAL, quizAnswers };
export const MVP_PILOT = 'mvp-pilot-v1';
export const QUIZ_VERSION = 'mvp-quiz-v1';
export const PROFILE_VERSION = 'mvp-quiz-profile-v1';
export const ROUND = 1;

const options = [
  { id: 'prefer', label: 'Mere interesseret', value: 1 },
  { id: 'avoid', label: 'Mindre interesseret', value: -1 },
  { id: 'neutral', label: 'Det gør ingen forskel', value: 0 },
  { id: 'unknown', label: 'Ved ikke / spring spørgsmålet over', value: null },
];

const packs = [
  ['food-kitchens', 'Køkkener', [
    ['cuisine_asian', 'asiatiske retter, fx japanske eller indiske retter'],
    ['cuisine_italian', 'italiensk mad, fx pizza eller pasta'],
    ['cuisine_danish_nordic', 'dansk eller nordisk mad, fx smørrebrød eller retter med nordiske sæsonråvarer'],
    ['cuisine_french', 'fransk bistro- eller restaurantmad'],
    ['cuisine_levantine_turkish', 'levantinsk eller tyrkisk mad, fx mezze eller retter fra kulgrill'],
  ]],
  ['food-menu', 'Menuvalg', [
    ['seafood_focus', 'et menukort med fisk og skaldyr som hovedfokus'],
    ['plant_based', 'mulighed for et vegetarisk eller vegansk måltid'],
  ]],
  ['culture-art', 'Kunst', [
    ['art_modern', 'udstillinger med samtidskunst, fx installationer eller nyere værker'],
    ['art_classical', 'udstillinger med ældre kunst, fx europæisk maleri'],
  ]],
  ['culture-experiences', 'Museumsoplevelser', [
    ['history', 'udstillinger om historiske begivenheder eller menneskers liv før i tiden'],
    ['interactive', 'aktiviteter, hvor man selv prøver noget i udstillingen'],
    ['science', 'udstillinger om naturvidenskab eller teknologi'],
  ]],
];

export const pilotDefinition = {
  quizVersion: QUIZ_VERSION,
  profileVersion: PROFILE_VERSION,
  contractVersion: contract.version,
  encoderVersion: contract.encoder,
  round: ROUND,
  consent: 'Vi bruger dine quizsvar og stedvurderinger til at undersøge anbefalinger i et eksamensprojekt. ' +
    'Dine svar gemmes under et tilfældigt deltager-ID. Deltagelse er frivillig, og du kan springe spørgsmål eller steder over og stoppe undervejs.',
  anchors: { restaurant: 'Schønnemann', museum: 'Experimentarium' },
  quizzes: packs.map(([id, title, questions]) => ({
    id, title, questions: questions.map(([feature, example]) => ({
      id: feature, feature, key: feature + '.interest',
      prompt: 'Hvordan påvirker det din interesse for stedet, hvis det har ' + example + '?', options,
    })),
  })),
};

export function buildProfile(quizzes, recorded) {
  const observations = new Map();
  for (const quiz of quizzes) {
    for (const question of quiz.questions) {
      const option = question.options.find(item => item.id === recorded[quiz.id]?.[question.id]);
      if (option && option.value !== null) observations.set(question.key, [question.feature, option.value]);
    }
  }
  const signals = new Map();
  for (const [feature, value] of observations.values()) {
    const values = signals.get(feature) ?? [];
    values.push(value);
    signals.set(feature, values);
  }
  return Object.fromEntries([...signals].map(([feature, values]) =>
    [feature, values.reduce((sum, value) => sum + value, 0) / values.length]));
}

export function publicQuizzes(quizzes) {
  return quizzes.map(({ id, title, questions }) => ({ id, title, questions: questions.map(({ id, prompt, options }) =>
    ({ id, prompt, options: options.map(({ id, label }) => ({ id, label })) })),
  }));
}

export const positiveCodes = place => Object.entries(place.features)
  .filter(([, role]) => role === 'primary' || role === 'offered').map(([code]) => code);
export const vectorKey = place => contract.features.filter(feature => feature.kind === place.kind)
  .map(feature => place.features[feature.code]).join(',');

function* combinations(items, count, start = 0, picked = []) {
  if (!count) { yield picked; return; }
  for (let i = start; i <= items.length - count; i++) {
    yield* combinations(items, count - 1, i + 1, [...picked, items[i]]);
  }
}

export function selectMvpPilotPlaces(places, userId, exposure = new Map(), anchors = pilotDefinition.anchors) {
  const ranks = new Map(places.map(place => [place.place_id,
    createHash('sha256').update(MVP_PILOT + ':' + userId + ':' + place.place_id).digest('hex')]));
  const seen = place => exposure.get(place.place_id) ?? 0;
  const order = (a, b) => ranks.get(a.place_id).localeCompare(ranks.get(b.place_id));
  const result = [];
  for (const [kind, quota] of Object.entries(QUOTAS)) {
    const available = places.filter(place => place.kind === kind);
    const anchor = available.find(place => place.name === anchors[kind]);
    if (!anchor) throw new Error('MVP pilot anchor missing: ' + kind);
    const unique = available.filter(place => vectorKey(place) !== vectorKey(anchor))
      .sort((a, b) => seen(a) - seen(b) || order(a, b));
    const groups = new Map();
    for (const place of unique) {
      const key = vectorKey(place);
      if (!groups.has(key)) groups.set(key, place);
    }
    const candidates = [...groups.values()].sort(order);
    const target = contract.features.filter(feature => feature.kind === kind).length;
    let best;
    let cost = Infinity;
    for (const pick of combinations(candidates, quota - 1)) {
      const group = [anchor, ...pick];
      const load = pick.reduce((sum, place) => sum + seen(place), 0);
      if (load < cost && new Set(group.flatMap(positiveCodes)).size === target) {
        best = group;
        cost = load;
      }
    }
    if (!best) throw new Error('No full-coverage MVP assignment for ' + kind);
    result.push(...best);
  }
  return result.sort(order);
}

export function validateMvpPilotDefinition() {
  const questions = pilotDefinition.quizzes.flatMap(quiz => quiz.questions);
  const features = new Set(questions.map(q => q.feature));
  if (features.size !== contract.features.length || contract.features.some(feature => !features.has(feature.code))) {
    throw new Error('Quiz definition must cover exactly the MVP feature contract');
  }
  const keyOwners = new Map();
  for (const question of questions) {
    if (keyOwners.has(question.key) && keyOwners.get(question.key) !== question.feature) {
      throw new Error('Observation key belongs to more than one feature');
    }
    keyOwners.set(question.key, question.feature);
  }
  return { version: MVP_PILOT, catalogVersion: MVP_CATALOG, questions: questions.length };
}
