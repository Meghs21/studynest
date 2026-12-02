export {};

// Lets the extension pages run as normal web pages too (for previewing/testing outside Chrome).
// Must be imported first.
if (typeof chrome === 'undefined' || !chrome.storage) {
  const listeners: ((c: Record<string, chrome.storage.StorageChange>, a: string) => void)[] = [];
  (globalThis as unknown as { chrome: unknown }).chrome = {
    storage: {
      local: {
        get: async (k: string) => ({ [k]: JSON.parse(localStorage.getItem('ext.' + k) ?? 'null') ?? undefined }),
        set: async (o: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(o)) {
            localStorage.setItem('ext.' + k, JSON.stringify(v));
            listeners.forEach((l) => l({ [k]: { newValue: v } }, 'local'));
          }
        },
      },
      onChanged: { addListener: (l: (typeof listeners)[number]) => listeners.push(l), removeListener: () => {} },
    },
    tabs: { create: ({ url }: { url: string }) => window.open(url, '_blank') },
  };
  window.addEventListener('storage', (e) => {
    if (!e.key?.startsWith('ext.') || e.newValue == null) return;
    const k = e.key.slice(4);
    listeners.forEach((l) => l({ [k]: { newValue: JSON.parse(e.newValue!) } }, 'local'));
  });
}
