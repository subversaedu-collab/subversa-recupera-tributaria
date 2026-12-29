import { autenticado, cookieSessao, senhaConfigurada, senhaValida } from "./_auth.js";

// Login provisório por senha única (APP_PASSWORD no painel de deploy).
// GET  -> estado da sessão, para o front decidir login x dashboard.
// POST -> { senha } valida e emite cookie HttpOnly assinado.
export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({ autenticado: autenticado(req), configurado: senhaConfigurada() });
  }
  if (req.method !== "POST") return res.status(405).json({ erro: "POST" });
  if (!senhaConfigurada()) {
    return res.status(503).json({ erro: "APP_PASSWORD não configurada no painel de deploy" });
  }
  const senha = req.body?.senha ?? req.body?.password;
  if (!senhaValida(senha)) {
    return res.status(401).json({ erro: "senha inválida" });
  }
  res.setHeader("Set-Cookie", cookieSessao(req));
  return res.status(200).json({ autenticado: true });
}
