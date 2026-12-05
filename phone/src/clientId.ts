// Persistent client UUID (3.3, 8.1).

const KEY = 'mergeConflict.clientId';

let memoryId: string | null = null;

// crypto.randomUUID() only exists on HTTPS; LAN mode is plain HTTP.
function uuidV4(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function getClientId(): string {
  // Accessing the storage object itself can throw when storage is blocked.
  for (const storage of [() => localStorage, () => sessionStorage]) {
    try {
      const s = storage();
      const existing = s.getItem(KEY);
      if (existing) return existing;
      const id = (memoryId ??= uuidV4());
      s.setItem(KEY, id);
      return id;
    } catch {
      // try the next fallback
    }
  }
  return (memoryId ??= uuidV4());
}
