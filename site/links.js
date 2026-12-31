// Preview cards can drop fragments. Keep reading old links, including hash-only navigation.
export function linkCode(key) {
  return new URLSearchParams(location.search).get(key) ?? location.hash.slice(1);
}

export function clearLink(key) {
  const url = new URL(location.href);
  if (url.searchParams.has(key)) url.searchParams.delete(key);
  else url.hash = '';
  history.replaceState(history.state, '', url);
}
