import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'zain_saved_offers_v1';
const EVENT_NAME = 'zain-favorites-updated';

function readIds(): number[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(Number).filter((n) => Number.isFinite(n)) : [];
  } catch {
    return [];
  }
}

export function toggleSavedOfferId(id: number): number[] {
  const current = readIds();
  const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted iframe modes
  }
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
  return next;
}

export function useSavedOffers() {
  const [savedIds, setSavedIds] = useState<number[]>(() =>
    typeof window !== 'undefined' ? readIds() : []
  );

  useEffect(() => {
    const onCustom = (e: Event) => {
      const custom = e as CustomEvent<number[]>;
      if (Array.isArray(custom.detail)) {
        setSavedIds(custom.detail);
      } else {
        setSavedIds(readIds());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setSavedIds(readIds());
      }
    };
    window.addEventListener(EVENT_NAME, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(EVENT_NAME, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const toggle = useCallback((id: number) => {
    const next = toggleSavedOfferId(id);
    setSavedIds(next);
  }, []);

  const isSaved = useCallback((id: number) => savedIds.includes(id), [savedIds]);

  return { savedIds, toggle, isSaved };
}
