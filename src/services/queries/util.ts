/** Para hooks com `enabled: id !== undefined`: a função da query só roda com o id presente. */
export function requireId(id: string | undefined): string {
  if (id === undefined) throw new Error('Identificador obrigatório.');
  return id;
}
