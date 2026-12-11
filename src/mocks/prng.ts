/** Gerador pseudoaleatório determinístico (mulberry32): mesma semente, mesmos números. */
export interface Rng {
  /** Número em [0, 1). */
  next(): number;
  /** Inteiro em [min, max], inclusive. */
  int(min: number, max: number): number;
  /** `true` com probabilidade `p` (0–1). */
  chance(p: number): boolean;
  pick<T>(items: readonly T[]): T;
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
  return {
    next,
    int,
    chance: (p) => next() < p,
    pick: <T>(items: readonly T[]): T => {
      const item = items[int(0, items.length - 1)];
      if (item === undefined) throw new RangeError('pick() em lista vazia');
      return item;
    },
  };
}

/** Hash de 32 bits (FNV-1a com base e primo configuráveis). */
function hash32(text: string, basis: number, prime: number): number {
  let h = basis >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, prime) >>> 0;
  }
  return h >>> 0;
}

/**
 * UUID v4 determinístico a partir de uma chave: a mesma chave sempre dá o mesmo UUID.
 * Usado nos IDs do seed (mesmo formato dos IDs criados pelo app, `crypto.randomUUID()`).
 * Cada metade dos 128 bits sai de um PRNG semeado por um hash diferente da chave.
 */
export function seedUuid(key: string): string {
  const high = createRng(hash32(key, 2_166_136_261, 16_777_619));
  const low = createRng(hash32(key, 0x9e3779b1, 0x85ebca6b));
  const bytes = Array.from({ length: 16 }, (_, i) => (i < 8 ? high : low).int(0, 255));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40; // versão 4
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // variante RFC 4122
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
