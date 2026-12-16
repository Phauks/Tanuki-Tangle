/**
 * Recovers a page that loaded without its stylesheet.
 *
 * While a deploy rolls out, the server can briefly answer an old or new
 * stylesheet's address with the page itself. An offline copy saved then keeps
 * the page instead of the stylesheet, so every visit after shows plain,
 * unstyled controls. When that happens this clears the offline copy and loads
 * the page once more from the network. It tries once per tab, so a real outage
 * can't start a reload loop.
 */
const TRIED_KEY = "styles:recovered:v1";

/** A design token from app.css; it is empty only when the stylesheet failed to load. */
const PROBE_TOKEN = "--ink";

export function stylesLoaded(): boolean {
  return getComputedStyle(document.documentElement).getPropertyValue(PROBE_TOKEN).trim() !== "";
}

/** Returns true when it started a reload, so the caller should not start the app. */
export function recoverMissingStyles(): boolean {
  // Only a built page links its stylesheet; in development Vite adds the styles
  // from script, after this runs.
  if (!document.querySelector('link[rel="stylesheet"]') || stylesLoaded()) return false;
  try {
    if (sessionStorage.getItem(TRIED_KEY)) return false;
    sessionStorage.setItem(TRIED_KEY, "1");
  } catch {
    return false;
  }
  void (async () => {
    try {
      const registrations = (await navigator.serviceWorker?.getRegistrations()) ?? [];
      await Promise.all(registrations.map((registration) => registration.unregister()));
      const names = (await globalThis.caches?.keys()) ?? [];
      await Promise.all(names.map((name) => caches.delete(name)));
    } finally {
      location.reload();
    }
  })();
  return true;
}
