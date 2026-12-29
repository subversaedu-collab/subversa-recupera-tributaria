import { authConfigurada, cookieSessao, diagnosticoAuth, usuarioDaSessao } from "./_auth.js";
import { lerEnv } from "./_env.js";

// Login Supabase Auth email/senha, validado só no servidor.
// GET  -> estado da sessão, para o front decidir login x dashboard.
// POST -> { email, senha } autentica em /auth/v1/token?grant_type=password
//         com SUPABASE_ANON_KEY e emite cookie HttpOnly assinado.
// Nenhuma chave do Supabase vai para o navegador.
export default async function handler(req, res) {
  if (req.method === "GET") {
    const usuario = usuarioDaSessao(req);
    return res.status(200).json({ autenticado: Boolean(usuario), configurado: authConfigurada(), configuracao: diagnosticoAuth(), usuario: usuario ? { id: usuario.id, email: usuario.email } : null });
  }
  if (req.method !== "POST") return res.status(405).json({ erro: "POST" });
  if (!authConfigurada()) {
    return res.status(503).json({ erro: "Autenticação não configurada: defina SUPABASE_URL, SUPABASE_ANON_KEY e SESSION_SECRET no painel de deploy" });
  }
  const email = String(req.body?.email || "").trim().toLowerCase();
  const senha = req.body?.senha ?? req.body?.password;
  if (!email || typeof senha !== "string" || !senha) return res.status(400).json({ erro: "informe email e senha" });
  const url = lerEnv("SUPABASE_URL").replace(/\/$/, "");
  const anonKey = lerEnv("SUPABASE_ANON_KEY");
  let resposta;
  try {
    resposta = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: senha }),
    });
  } catch { return res.status(502).json({ erro: "não consegui falar com o Supabase Auth" }); }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok || !dados.user?.id) return res.status(401).json({ erro: "email ou senha inválidos" });
  const usuario = { id: dados.user.id, email: dados.user.email || email };
  res.setHeader("Set-Cookie", cookieSessao(req, usuario, dados.expires_in));
  return res.status(200).json({ autenticado: true, usuario });
}
