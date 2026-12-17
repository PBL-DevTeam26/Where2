import { readFileSync } from 'node:fs';

const specification = JSON.parse(readFileSync(new URL('../../../database/seeds/mvp-pilot-v2.json', import.meta.url), 'utf8'));

export const quizDefinitionV2 = {
  quizVersion: 'mvp-quiz-v2',
  profileVersion: 'mvp-quiz-profile-v2',
  quizzes: specification.quiz,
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
  return completed ? profileFromSteps(steps, recorded) : null;
}

export function profileFromSteps(steps, recorded) {
  const profile = { features: {}, interest: {}, priorities: {}, vegetarianRequirement: 'unresolved', answerStatuses: {} };
  for (const step of steps) {
    if (!Object.hasOwn(recorded, step.id)) continue;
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
