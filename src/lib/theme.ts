export type ColorMode = 'light' | 'dark';

/** The key index.html's first-paint script reads the saved choice from. */
const STORAGE_KEY = 'theme';

const isColorMode = (value: unknown): value is ColorMode =>
  value === 'light' || value === 'dark';

/** The scheme the index.html script wrote, or else the OS preference. */
export function initialColorMode(): ColorMode {
  if (typeof document === 'undefined') return 'light';
  const written = document.documentElement.getAttribute('data-theme');
  if (isColorMode(written)) return written;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export function saveColorMode(mode: ColorMode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Storage is blocked, so the choice lasts until the page reloads.
  }
}
