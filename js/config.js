// Conexão com o Supabase (nuvem). Com os dois campos vazios, o app funciona só neste navegador.
// A chave "publishable" (ou a antiga "anon") PODE ficar pública: quem protege os dados são as regras RLS
// de supabase/esquema.sql. NUNCA coloque aqui a chave "secret" / "service_role".
export const SUPABASE_URL = '';
export const SUPABASE_KEY = '';
