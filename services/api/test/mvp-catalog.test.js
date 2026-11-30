import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { analyzeCatalog, catalogDigest, contract, fileDigest, placeProblems } from '../src/mvp-catalog.js';
import { matchCatalogVenue } from '../src/mvp-identity.js';

const bytes = readFileSync(new URL('../../../database/seeds/mvp-catalog-v1.json', import.meta.url));
const manifest = JSON.parse(bytes);

test('catalog has fifty verified and distinct identities with documented primary coverage', () => {
  const { errors, byKind } = analyzeCatalog(manifest);
  assert.deepEqual(errors, []);
  assert.equal(manifest.places.length, 50);
  assert.equal(contract.features.length, 12);
  assert.equal(byKind.restaurant.places, 25);
  assert.equal(byKind.museum.places, 25);
  assert.equal(byKind.restaurant.stateCombinations + byKind.museum.stateCombinations, 23);
  assert.equal(catalogDigest(manifest), catalogDigest({ ...manifest, places: [...manifest.places].reverse() }));
  assert.notEqual(fileDigest(bytes), fileDigest(JSON.stringify(manifest)));
  assert.equal(manifest.places.filter(place => place.source === 'official' && place.osmAliases.length > 0).length, 27);
});

test('future places use the same validator and unsupported absence is rejected', () => {
  const place = structuredClone(manifest.places.find(candidate => candidate.source === 'official'));
  place.source = 'official';
  place.sourceId = 'https://example.org/a-new-venue';
  assert.deepEqual(placeProblems(place, manifest.verifiedOn), []);
  assert(placeProblems({ ...place, address: '' }, manifest.verifiedOn).includes('Incomplete structured address or evidence'));
  const unknown = Object.keys(place.features).find(code => place.features[code] === 'unknown');
  place.features[unknown] = 'absent';
  assert(placeProblems(place, manifest.verifiedOn).includes('Missing evidence for ' + unknown));
  place.evidence[unknown] = { type: 'official', url: place.sourceId, checkedOn: manifest.verifiedOn,
    detail: 'Fixture: the venue explicitly excludes this feature from its programme.' };
  assert.deepEqual(placeProblems(place, manifest.verifiedOn), []);
  delete place.features[unknown];
  assert(placeProblems(place, manifest.verifiedOn).includes('Provide one valid state per applicable feature'));
});

test('OSM protection resolves every new venue and does not conflate nearby operators or branches', () => {
  for (const venue of manifest.places.filter(place => place.source === 'official')) {
    const location = { latitude: venue.latitude, longitude: venue.longitude, kind: venue.kind };
    const venueId = venue.osmAliases[0]?.id;
    if (venueId) assert.equal(matchCatalogVenue(manifest.places, { ...location, sourceId: venueId }), venue);
    assert.equal(matchCatalogVenue(manifest.places, { ...location, sourceId: 'node/1', tags: { name: venue.importNames[0] } }), venue);
  }
  const mahalle = manifest.places.find(place => place.name.startsWith('Mahalle'));
  const tags = { name: 'Pantella', 'addr:street': 'Nørrebrogade', 'addr:housenumber': '51', 'addr:postcode': '2200' };
  const branch = { latitude: mahalle.latitude, longitude: mahalle.longitude, sourceId: 'node/1', kind: 'restaurant' };
  assert.equal(matchCatalogVenue(manifest.places, { ...branch, tags }), undefined);
  assert.equal(matchCatalogVenue(manifest.places, { ...branch, latitude: 55.7, tags: { name: 'Mahalle' } }), undefined);
  assert.equal(matchCatalogVenue(manifest.places, { ...branch, latitude: 55.7, tags: { ...tags, name: 'Mahalle' } }), mahalle);
});

test('an offered feature cannot qualify a site and unknown has no evidence', () => {
  const place = structuredClone(manifest.places[0]);
  const primary = Object.keys(place.features).find(code => place.features[code] === 'primary');
  for (const code of Object.keys(place.features)) {
    if (place.features[code] === 'primary') place.features[code] = 'offered';
  }
  assert(placeProblems(place, manifest.verifiedOn).includes('At least one documented primary feature is required'));
  place.features[primary] = 'unknown';
  assert(placeProblems(place, manifest.verifiedOn).includes('Evidence is only valid for known states in this domain'));
});
