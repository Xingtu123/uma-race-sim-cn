import { useSyncExternalStore } from 'react';

const key = 'uma-race-sim:theme';
function subscribe(update: () => void) {
  window.addEventListener('uma-theme-change', update);
  return () => window.removeEventListener('uma-theme-change', update);
}

export function initializeTheme() {
  try {
    document.documentElement.classList.toggle('dark', localStorage.getItem(key) === 'dark');
  } catch { /* Storage is optional. */ }
}

export function toggleTheme() {
  const dark = document.documentElement.classList.toggle('dark');
  try { localStorage.setItem(key, dark ? 'dark' : 'light'); } catch { /* Session only. */ }
  window.dispatchEvent(new Event('uma-theme-change'));
}

export function useDarkTheme() {
  return useSyncExternalStore(subscribe, () => document.documentElement.classList.contains('dark'), () => false);
}
