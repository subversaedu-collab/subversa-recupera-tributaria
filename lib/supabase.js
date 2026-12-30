import { lerEnv } from "./env.js";

// Cliente mínimo do Supabase via REST. A service role fica só no servidor
// (variáveis da Vercel), nunca no navegador.
export function supabase() {
  const url = lerEnv("SUPABASE_URL");
  const key = lerEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Base não configurada. Avise o administrador.");
  return { url: url.replace(/\/$/, ""), key };
}

export async function rest(caminho, opcoes = {}) {
  const { url, key } = supabase();
  const r = await fetch(`${url}/rest/v1/${caminho}`, {
    ...opcoes,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(opcoes.headers || {}),
    },
  });
  const texto = await r.text();
  const dados = texto ? JSON.parse(texto) : null;
  if (!r.ok) throw new Error(dados?.message || `Base ${r.status}`);
  return dados;
}
