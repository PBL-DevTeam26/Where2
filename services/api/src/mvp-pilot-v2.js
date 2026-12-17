
import { readFileSync } from 'node:fs';
import { contractV2, MVP_CATALOG_V2, MVP_CATALOG_V23 } from './mvp-catalog.js';
import { quizDefinitionV2 } from './mvp-quiz-v2.js';

export { buildProfileV2, quizStepsV2, requiresVegetarianMeal } from './mvp-quiz-v2.js';

const specification = JSON.parse(readFileSync(new URL('../../../database/seeds/mvp-pilot-v2.json', import.meta.url), 'utf8'));
export const MVP_PILOT_V2 = specification.version;
export const MVP_PILOT_V23 = 'explorexp-pilot-v2.3-round-3';
export const ORDINAL_PILOTS = [MVP_PILOT_V2, MVP_PILOT_V23];
export const pilotDefinitionV2 = {
  ...quizDefinitionV2,
  contractVersion: contractV2.version,
  encoderVersion: contractV2.encoder,
  catalogVersion: MVP_CATALOG_V2,
  round: 2,
  ratingScale: 'ordinal-v2',
  consent: 'Vi bruger dine quizsvar og stedvurderinger til at undersøge anbefalinger i et eksamensprojekt. Deltagelse er frivillig. Dine svar gemmes under et tilfældigt deltager-ID, og du kan springe spørgsmål og steder over eller stoppe undervejs.',
  assignments: specification.assignments,
};
export const pilotDefinitionV23 = {
  ...pilotDefinitionV2,
  catalogVersion: MVP_CATALOG_V23,
  round: 3,
  assignments: JSON.parse(readFileSync(new URL('../../../database/seeds/mvp-pilot-v2.3-assignments.json', import.meta.url), 'utf8')),
};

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
