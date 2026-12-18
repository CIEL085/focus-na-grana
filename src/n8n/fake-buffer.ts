/** Imita só o `toString(encoding)` do Buffer do Node (o suficiente para `decodeText`), sem precisar dos tipos do Node. */
export function fakeBuffer(text: string, encoding: 'utf8' | 'latin1' = 'utf8') {
  const bytes = encoding === 'utf8' ? new TextEncoder().encode(text) : Uint8Array.from(text, (c) => c.charCodeAt(0));
  return {
    toString: (as: string) => new TextDecoder(as === 'latin1' ? 'windows-1252' : 'utf-8').decode(bytes),
  };
}
