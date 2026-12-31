export const linkCode = key => new URLSearchParams(location.search).get(key) ?? '';

export function clearLink(key) {
  const url = new URL(location.href);
  url.searchParams.delete(key);
  history.replaceState(history.state, '', url);
}
