
import { readFileSync } from 'node:fs';
import { contractV2, MVP_CATALOG_V2, MVP_CATALOG_V23 } from './mvp-catalog.js';

const specification = JSON.parse(readFileSync(new URL('../../../database/seeds/mvp-pilot-v2.json', import.meta.url), 'utf8'));
export const MVP_PILOT_V2 = specification.version;
export const MVP_PILOT_V23 = 'explorexp-pilot-v2.3-round-3';
export const ORDINAL_PILOTS = [MVP_PILOT_V2, MVP_PILOT_V23];
export const pilotDefinitionV2 = {
  quizVersion: 'mvp-quiz-v2',
  profileVersion: 'mvp-quiz-profile-v2',
  contractVersion: contractV2.version,
  encoderVersion: contractV2.encoder,
  catalogVersion: MVP_CATALOG_V2,
  round: 2,
  ratingScale: 'ordinal-v2',
  consent: 'Vi bruger dine quizsvar og stedvurderinger til at undersøge anbefalinger i et eksamensprojekt. Deltagelse er frivillig. Dine svar gemmes under et tilfældigt deltager-ID, og du kan springe spørgsmål og steder over eller stoppe undervejs.',
  quizzes: specification.quiz,
  assignments: specification.assignments,
};
export const pilotDefinitionV23 = {
  ...pilotDefinitionV2,
  catalogVersion: MVP_CATALOG_V23,
  round: 3,
  assignments: JSON.parse(readFileSync(new URL('../../../database/seeds/mvp-pilot-v2.3-assignments.json', import.meta.url), 'utf8')),
};

const scale = (labels, min) => labels.map((label, index) => ({ id: String(min + index), label, value: min + index }));
const uncertain = { id: 'unknown', label: 'Ved ikke' };
const skipped = { id: 'skip', label: 'Spring over' };
const interest = scale(['Slet ikke', 'Lidt', 'Noget', 'Meget', 'Rigtig meget'], 0);
const preference = scale(['Meget mindre tilbøjelig', 'Lidt mindre tilbøjelig', 'Ingen forskel',
  'Lidt mere tilbøjelig', 'Meget mere tilbøjelig'], -2);
export const requiresVegetarianMeal = answer => answer === 'no';

export function quizStepsV2(definition, recorded) {
  const steps = [];
  for (const [index, kind] of ['restaurant', 'museum'].entries()) {
    const title = kind === 'restaurant' ? 'Restauranter' : 'Museer';
    const rows = definition.quizzes.filter(row => row.round === kind);
    const questions = rows.filter(row => !row.id.startsWith('priority_') && row.id !== 'requires_vegetarian_meal')
      .map(row => {
        const isInterest = row.id === 'interest_' + kind;
        return { id: row.id, prompt: row.prompt, hint: isInterest ? undefined : row.display,
          options: [...(isInterest ? interest : preference), uncertain, skipped] };
      });
    steps.push({ id: kind, title, roundNumber: index + 1, questions });

    const answers = recorded[kind];
    if (!answers) break;
    const followup = [];
    if (kind === 'restaurant' && answers.plant_based === '2') {
      const row = rows.find(row => row.id === 'requires_vegetarian_meal');
      followup.push({ id: row.id, prompt: row.prompt,
        options: [{ id: 'yes', label: 'Ja' }, { id: 'no', label: 'Nej' }, uncertain] });
    } else {
      const ranked = questions.slice(1).filter(question => Number(answers[question.id]) > 0);
      const maximum = Math.max(...ranked.map(question => Number(answers[question.id])));
      const tied = ranked.filter(question => Number(answers[question.id]) === maximum);
      if (tied.length > 1) {
        const row = rows.find(row => row.id === 'priority_' + kind);
        followup.push({ id: row.id, prompt: row.prompt, options: [
          ...tied.map(question => ({ id: question.id, label: question.prompt })),
          { id: 'equal', label: 'Lige tungt' },
        ] });
      }
    }
    if (followup.length) {
      const id = kind + '-followup';
      steps.push({ id, title, roundNumber: index + 1, questions: followup });
      if (!recorded[id]) break;
    }
  }
  return steps;
}

export function buildProfileV2(definition, recorded) {
  const steps = quizStepsV2(definition, recorded);
  const completed = steps.some(step => step.id === 'museum') && steps.every(step => recorded[step.id]);
  if (!completed) return null;
  const profile = { features: {}, interest: {}, priorities: {}, vegetarianRequirement: 'unresolved', answerStatuses: {} };
  for (const step of steps) {
    for (const question of step.questions) {
      const answer = recorded[step.id][question.id];
      const option = question.options.find(option => option.id === answer);
      if (!option) throw new Error('Invalid stored V2 quiz answer');
      profile.answerStatuses[question.id] = answer === 'unknown' || answer === 'skip' ? answer : 'answered';
      if (question.id.startsWith('interest_') && Number.isInteger(option.value)) {
        profile.interest[step.id] = option.value;
      } else if (question.id.startsWith('priority_')) {
        profile.priorities[question.id.slice('priority_'.length)] = answer;
      } else if (question.id === 'requires_vegetarian_meal') {
        if (requiresVegetarianMeal(answer)) profile.vegetarianRequirement = 'required';
      } else if (Number.isInteger(option.value)) {
        profile.features[question.id] = option.value;
      }
    }
  }
  return profile;
}

export function validateAssignments(definition, places) {
  const byId = new Map(places.map(place => [place.place_id, place.kind]));
  const slots = Object.entries(definition.assignments);
  const followup = definition.catalogVersion === MVP_CATALOG_V23;
  const firstSlot = followup ? 11 : 1;
  if (slots.length !== (followup ? 20 : 10) || slots.some(([slot, ids], index) =>
    slot !== 'P' + String(index + firstSlot).padStart(2, '0') ||
    ids.length !== 15 || new Set(ids).size !== 15 ||
    ids.filter(id => byId.get(id) === 'restaurant').length !== 8 ||
    ids.filter(id => byId.get(id) === 'museum').length !== 7)) {
    throw new Error('Invalid V2 assignment slots');
  }
  if (followup) {
    const counts = Object.groupBy(slots.flatMap(([, ids]) => ids), id => id);
    if (byId.size !== 50 || [...byId].some(([id, kind]) => {
      const minimum = kind === 'restaurant' ? 6 : 5;
      const exposed = counts[id]?.length ?? 0;
      return exposed < minimum || exposed > minimum + 1;
    })) throw new Error('Unbalanced V2.3 place coverage');
  }
}
