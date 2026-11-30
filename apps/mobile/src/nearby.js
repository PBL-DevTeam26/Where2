export const NEARBY_RADIUS_KM = 5;
const radians = degrees => degrees * Math.PI / 180;

export function findNearbyPlaces(places, origin) {
  const nearby = [];
  for (const place of places) {
    if (place.latitude == null || place.longitude == null ||
        String(place.latitude).trim() === '' || String(place.longitude).trim() === '') continue;
    const lat = Number(place.latitude);
    const lon = Number(place.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const a = Math.sin(radians(lat - origin.latitude) / 2) ** 2 +
      Math.cos(radians(origin.latitude)) * Math.cos(radians(lat)) *
      Math.sin(radians(lon - origin.longitude) / 2) ** 2;
    const distanceKm = 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, a)));
    if (distanceKm <= NEARBY_RADIUS_KM) nearby.push({...place, distanceKm});
  }
  return nearby.sort((a, b) => a.distanceKm - b.distanceKm);
}

export function formatDistance(km) {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace('.', ',')} km`;
}
