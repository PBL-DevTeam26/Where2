import * as Location from 'expo-location';

export async function getCurrentCoordinates() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new Error(permission.canAskAgain
      ? 'Giv adgang til placering for at se steder i nærheden.'
      : 'Tillad placering i telefonens appindstillinger, og prøv igen.');
  }
  if (!await Location.hasServicesEnabledAsync()) {
    throw new Error('Slå placering til på telefonen, og prøv igen.');
  }

  let timer;
  try {
    const {coords} = await Promise.race([
      Location.getCurrentPositionAsync({accuracy: Location.Accuracy.Balanced}),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 20000);
      }),
    ]);
    return {latitude: coords.latitude, longitude: coords.longitude};
  } catch {
    throw new Error('Placeringen kunne ikke findes. Prøv igen med bedre GPS-signal.');
  } finally {
    clearTimeout(timer);
  }
}
