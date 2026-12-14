import { contractV2 } from './mvp-catalog.js';
import { recommendationProfile } from './mvp-preferences.js';

export async function fetchPrediction(body) {
  try {
    const response = await fetch(`${process.env.ML_URL ?? 'http://localhost:8101'}/predict`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(2000), body: JSON.stringify(body),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

// Serving port of the frozen ML-03B preference_match_score. Keep the integer
// numerator and normalize once, including ties. Tested against the Python reference.
export function preferenceMatchScore(profile, place) {
  let norm = 0;
  let match = 0;
  for (const [code, state] of Object.entries(place.features)) {
    const value = profile.features[code] ?? 0;
    norm += Math.abs(value);
    if (state === 'primary') match += 2 * value;
    else if (state === 'offered') match += Math.max(value, 0);
  }
  const interest = (profile.interest[place.kind] ?? 2) - 2;
  return norm ? (match + norm * interest) / (2 * norm) : interest / 2;
}

function completeScores(result, places, catalogVersion) {
  if (result?.source !== 'trained_model' || result.catalog_version !== catalogVersion ||
      result.contract_version !== contractV2.version || result.encoder_version !== contractV2.encoder ||
      typeof result.model_version !== 'string' || !result.model_version ||
      !Array.isArray(result.scores) || result.scores.length !== places.length) return null;
  const values = new Map();
  for (const row of result.scores) {
    if (!row || !Number.isFinite(row.score) || row.score < 0 || row.score > 1 || values.has(row.id)) return null;
    values.set(row.id, row.score);
  }
  return places.every(place => values.has(place.id)) ? values : null;
}

export async function rankMvpCatalog(db, userId, catalog) {
  const base = { source: 'mvp_catalog', catalogVersion: catalog.version };
  if (!catalog.items.every(place => place.contractVersion === contractV2.version)) {
    return { ...base, items: catalog.items };
  }
  const { profile, profileStatus, vegetarianRequired } = await recommendationProfile(db, userId);
  // Only a documented vegetarian or vegan main meal satisfies the catalogue rule.
  const candidates = vegetarianRequired ? catalog.items.filter(place => place.kind !== 'restaurant' ||
    ['primary', 'offered'].includes(place.features.plant_based)) : catalog.items;
  const eligible = vegetarianRequired ? candidates.map(place => place.kind === 'restaurant'
    ? { ...place, dietaryMatch: 'documented_catalog' } : place) : candidates;
  const state = { ...base, profileStatus, vegetarianRequired };
  if (profileStatus !== 'ready' || !eligible.length) return { ...state, items: eligible };

  const result = await fetchPrediction({
    catalog_version: catalog.version, contract_version: contractV2.version, encoder_version: contractV2.encoder,
    profile, places: eligible.map(({ id, kind, features }) => ({ id, kind, features })),
  });
  const scores = completeScores(result, eligible, catalog.version);
  const items = eligible.map(place => ({
    ...place, matchScore: scores ? scores.get(place.id) : preferenceMatchScore(profile, place),
  })).sort((a, b) => b.matchScore - a.matchScore || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { ...state, source: scores ? 'trained_model' : 'preference_match',
    ...(scores ? { modelVersion: result.model_version } : {}), items };
}
