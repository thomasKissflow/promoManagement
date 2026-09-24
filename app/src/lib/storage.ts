import { useCallback, useState } from "react";

// localStorage can throw (private window, blocked site data, the Kissflow iframe). Never let it break a screen.
export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Keep the value in memory only.
  }
}

export function removeStored(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nothing stored, nothing to remove.
  }
}

/** A string key-value store. The demo clock and demo services take one, so tests inject memoryStore(). */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export const browserStore: KeyValueStore = { get: readStored, set: writeStored, remove: removeStored };

export function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const m = new Map(Object.entries(initial));
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
}

export function usePersistentFlag(key: string, initial: boolean): [boolean, (v: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    const stored = readStored(key);
    return stored === null ? initial : stored === "1";
  });
  const set = useCallback(
    (v: boolean) => {
      setValue(v);
      writeStored(key, v ? "1" : "0");
    },
    [key]
  );
  return [value, set];
}
