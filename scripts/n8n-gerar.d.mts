export const SUPABASE_URL_PLACEHOLDER: string;
export const CREDENTIALS: Record<'supabase' | 'anthropic' | 'smtp' | 'telegram', string>;
export function libSource(file: string): string;
/** { nome-do-arquivo.json: texto JSON como o gerador escreveria } */
export function renderWorkflows(): Promise<Record<string, string>>;
