const normal = value => String(value ?? '').toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae')
  .normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]/g, '');

export function matchCatalogVenue(places, { sourceId, kind, latitude, longitude, tags = {} }) {
  const byId = places.find(place => (place.source === 'osm' && place.sourceId === sourceId) ||
    place.osmAliases?.some(alias => alias.id === sourceId));
  if (byId) return byId;

  const names = [tags.name, tags['name:da'], tags['name:en'], tags.alt_name].filter(Boolean)
    .flatMap(name => name.split(';')).map(normal).filter(Boolean);
  const matches = places.filter(place => {
    if (place.kind !== kind || ![place.name, ...(place.importNames ?? [])].some(name => names.includes(normal(name)))) return false;
    const address = place.address;
    const sameStreet = address && normal(tags['addr:street']) === normal(address.street);
    const sameNumber = address && normal(tags['addr:housenumber']) === normal(address.houseNumber);
    const postcode = tags['addr:postcode'];
    if (sameStreet && sameNumber && (!postcode || postcode === address.postcode)) return true;
    const north = (latitude - place.latitude) * 111200;
    const east = (longitude - place.longitude) * 111200 * Math.cos(place.latitude * Math.PI / 180);
    return Math.hypot(north, east) <= 100;
  });
  if (matches.length > 1) throw new Error('Ambiguous MVP venue for OSM object ' + sourceId);
  return matches[0];
}
