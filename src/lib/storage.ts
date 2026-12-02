import { useEffect, useState } from 'react';

const isPlainObject = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x);

/** useState that persists to localStorage under `key`. */
export function useLocal<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return initial;
      const stored = JSON.parse(raw);
      // Merge stored objects over defaults so newly added fields get sane values.
      return (isPlainObject(initial) && isPlainObject(stored) ? { ...initial, ...stored } : stored) as T;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue] as const;
}
