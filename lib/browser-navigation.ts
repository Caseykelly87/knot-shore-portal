/**
 * A full page load of a path on this site, in place of a client-side
 * route change. Its own module so tests can replace it.
 */
export function openPage(path: string): void {
  window.location.assign(path);
}
