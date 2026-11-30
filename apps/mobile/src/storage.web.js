export async function getItemAsync(key) {
  return window.localStorage.getItem(key);
}

export async function setItemAsync(key, value) {
  window.localStorage.setItem(key, value);
}
