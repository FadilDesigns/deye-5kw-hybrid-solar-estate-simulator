const KEY = 'hst-theme';
export type Theme = 'auto' | 'light' | 'dark';

const read = (): Theme | null => {
  try {
    return localStorage.getItem(KEY) as Theme | null;
  } catch {
    return null; // storage can be blocked in embedded pages
  }
};
export const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
export const isDark = () => (document.documentElement.dataset.theme ?? (systemDark() ? 'dark' : 'light')) === 'dark';

export function initTheme(): void {
  const saved = read();
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
}
export function toggleTheme(): Theme {
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Not remembered, still applied.
  }
  return next;
}
