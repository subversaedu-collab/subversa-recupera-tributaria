// Senha provisória de entrada (por desencargo, antes do deploy).
// A senha vem da variável APP_PASSWORD no painel de deploy — nunca hardcoded,
// nunca no navegador. A sessão é um cookie HttpOnly assinado com HMAC;
// o segredo de assinatura é SESSION_SECRET ou, na falta dele, a própria
// APP_PASSWORD (trocar a senha invalida as sessões nesse caso).
import { createHmac, createHash, timingSafeEqual } from "node:crypto";

export const COOKIE_SESSAO = "apurador_sessao";
const DURACAO_SEGUNDOS = 12 * 60 * 60; // 12h

function segredo() {
  return process.env.SESSION_SECRET || process.env.APP_PASSWORD || null;
}

export function senhaConfigurada() {
  return Boolean(process.env.APP_PASSWORD);
}

// Comparação em tempo constante, sem vazar tamanho.
export function igualSeguro(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function senhaValida(senha) {
  return senhaConfigurada() && igualSeguro(senha, process.env.APP_PASSWORD);
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");

function assinar(payload) {
  return createHmac("sha256", segredo()).update(payload).digest("base64url");
}

export function criarTokenSessao(agora = Date.now()) {
  const payload = b64url(JSON.stringify({ sub: "app", exp: Math.floor(agora / 1000) + DURACAO_SEGUNDOS }));
  return `${payload}.${assinar(payload)}`;
}

export function tokenValido(token, agora = Date.now()) {
  if (!segredo() || typeof token !== "string") return false;
  const [payload, assinatura, ...resto] = token.split(".");
  if (!payload || !assinatura || resto.length) return false;
  if (!igualSeguro(assinatura, assinar(payload))) return false;
  try {
    const dados = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return dados.sub === "app" && typeof dados.exp === "number" && dados.exp > Math.floor(agora / 1000);
  } catch {
    return false;
  }
}

function lerCookies(req) {
  const bruto = req.headers?.cookie || "";
  const cookies = {};
  for (const parte of bruto.split(";")) {
    const i = parte.indexOf("=");
    if (i > 0) cookies[parte.slice(0, i).trim()] = decodeURIComponent(parte.slice(i + 1).trim());
  }
  return cookies;
}

export function autenticado(req) {
  return senhaConfigurada() && tokenValido(lerCookies(req)[COOKIE_SESSAO]);
}

function atributosCookie(req, maxAge) {
  const proto = req.headers?.["x-forwarded-proto"] || "";
  const seguro = proto === "https" || process.env.VERCEL === "1" || process.env.NETLIFY === "true" || process.env.NODE_ENV === "production";
  return [
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    ...(seguro ? ["Secure"] : []),
  ].join("; ");
}

export function cookieSessao(req) {
  return `${COOKIE_SESSAO}=${encodeURIComponent(criarTokenSessao())}; ${atributosCookie(req, DURACAO_SEGUNDOS)}`;
}

export function cookieLogout(req) {
  return `${COOKIE_SESSAO}=; ${atributosCookie(req, 0)}`;
}

// Porta das rotas de dados: sem APP_PASSWORD configurada, nada abre (503);
// sem sessão válida, 401. Retorna true só quando pode seguir.
export function exigirSessao(req, res) {
  if (!senhaConfigurada()) {
    res.status(503).json({ erro: "APP_PASSWORD não configurada no painel de deploy" });
    return false;
  }
  if (!autenticado(req)) {
    res.status(401).json({ erro: "não autenticado" });
    return false;
  }
  return true;
}
