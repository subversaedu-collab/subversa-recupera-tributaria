// Autenticação Supabase Auth (email/senha), aposentando a senha provisória.
// Quem valida email/senha é o Supabase, chamado só no servidor com
// SUPABASE_ANON_KEY (nunca no navegador nem no código). A sessão daqui é um
// cookie HttpOnly assinado com HMAC (SESSION_SECRET) contendo id/email do
// usuário e expiração; o access token do Supabase não vai para o navegador.
import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { diagnosticoEnv, lerEnv } from "./_env.js";

export const COOKIE_SESSAO = "apurador_sessao";
const DURACAO_MAXIMA_SEGUNDOS = 12 * 60 * 60; // teto de 12h por sessão

export const VARIAVEIS_AUTH = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SESSION_SECRET"];
export function diagnosticoAuth() { return diagnosticoEnv(VARIAVEIS_AUTH); }
export function authConfigurada() {
  return VARIAVEIS_AUTH.every((nome) => Boolean(lerEnv(nome)));
}
function segredo() { return lerEnv("SESSION_SECRET") || null; }
export function igualSeguro(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}
const b64url = (buf) => Buffer.from(buf).toString("base64url");
function assinar(payload) { return createHmac("sha256", segredo()).update(payload).digest("base64url"); }
export function criarTokenSessao(usuario, duracaoSegundos = 3600, agora = Date.now()) {
  const duracao = Math.max(60, Math.min(Number(duracaoSegundos) || 3600, DURACAO_MAXIMA_SEGUNDOS));
  const payload = b64url(JSON.stringify({ sub: usuario.id, email: usuario.email, exp: Math.floor(agora / 1000) + duracao }));
  return { token: `${payload}.${assinar(payload)}`, duracao };
}
export function sessaoDoToken(token, agora = Date.now()) {
  if (!segredo() || typeof token !== "string") return null;
  const [payload, assinatura, ...resto] = token.split(".");
  if (!payload || !assinatura || resto.length) return null;
  if (!igualSeguro(assinatura, assinar(payload))) return null;
  try {
    const dados = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!dados.sub || typeof dados.exp !== "number" || dados.exp <= Math.floor(agora / 1000)) return null;
    return { id: dados.sub, email: dados.email || null, exp: dados.exp };
  } catch { return null; }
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
export function usuarioDaSessao(req) {
  if (!authConfigurada()) return null;
  return sessaoDoToken(lerCookies(req)[COOKIE_SESSAO]);
}
export function autenticado(req) { return Boolean(usuarioDaSessao(req)); }
function atributosCookie(req, maxAge) {
  const proto = req.headers?.["x-forwarded-proto"] || "";
  const seguro = proto === "https" || lerEnv("VERCEL") === "1" || lerEnv("NETLIFY") === "true" || lerEnv("NODE_ENV") === "production";
  return ["HttpOnly", "Path=/", "SameSite=Lax", `Max-Age=${maxAge}`, ...(seguro ? ["Secure"] : [])].join("; ");
}
export function cookieSessao(req, usuario, duracaoSegundos) {
  const { token, duracao } = criarTokenSessao(usuario, duracaoSegundos);
  return `${COOKIE_SESSAO}=${encodeURIComponent(token)}; ${atributosCookie(req, duracao)}`;
}
export function cookieLogout(req) { return `${COOKIE_SESSAO}=; ${atributosCookie(req, 0)}`; }
// Porta das rotas de dados: sem Supabase Auth configurado, nada abre (503);
// sem sessão válida, 401. Retorna o usuário da sessão ou null.
export function exigirSessao(req, res) {
  if (!authConfigurada()) {
    res.status(503).json({ erro: "Autenticação não configurada: defina SUPABASE_URL, SUPABASE_ANON_KEY e SESSION_SECRET no painel de deploy" });
    return null;
  }
  const usuario = usuarioDaSessao(req);
  if (!usuario) { res.status(401).json({ erro: "não autenticado" }); return null; }
  return usuario;
}
