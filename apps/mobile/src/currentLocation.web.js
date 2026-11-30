export async function getCurrentCoordinates() {
  if (!window.isSecureContext) {
    throw new Error('Åbn appen via HTTPS eller localhost for at bruge din placering.');
  }
  if (!navigator.geolocation) {
    throw new Error('Denne browser understøtter ikke placering.');
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({coords}) => resolve({latitude: coords.latitude, longitude: coords.longitude}),
      error => reject(new Error(error.code === 1
        ? 'Tillad placering i browserens indstillinger, og prøv igen.'
        : 'Placeringen kunne ikke findes. Prøv igen.')),
      {maximumAge: 0, timeout: 20000},
    );
  });
}
