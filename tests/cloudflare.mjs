import assert from "node:assert/strict";
// process.env propositalmente errado/ausente: quem manda é context.env.
process.env.SUPABASE_URL = "https://process-env-errado.supabase.co";
delete process.env.SUPABASE_ANON_KEY;
delete process.env.SESSION_SECRET;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const env = {
  SUPABASE_URL: "https://exemplo.supabase.co",
  SUPABASE_ANON_KEY: "anon-cloudflare-teste",
  SESSION_SECRET: "segredo-cloudflare-teste",
  SUPABASE_SERVICE_ROLE_KEY: "service-cloudflare-teste",
};
const ctx = (url, init = {}) => ({ env, request: new Request(url, init) });

const login = await import("../functions/api/login.js");
const logout = await import("../functions/api/logout.js");
const modulo = await import("../functions/api/modulo.js");
const importar = await import("../functions/api/importar.js");
const usuarios = await import("../functions/api/usuarios.js");
for (const m of [login, logout, modulo, importar, usuarios])
  assert.equal(typeof m.onRequest, "function");

// GET /api/login enxerga as variáveis do binding, sem vazar valores.
let r = await login.onRequest(ctx("https://apurador.pages.dev/api/login"));
assert.equal(r.status, 200);
let corpo = await r.json();
assert.equal(corpo.configurado, true);
assert.deepEqual(corpo.configuracao,
  { SUPABASE_URL: true, SUPABASE_ANON_KEY: true, SESSION_SECRET: true });
assert.equal(corpo.autenticado, false);

// Sem sessão, módulo e importação continuam fechados.
r = await modulo.onRequest(ctx("https://apurador.pages.dev/api/modulo?nome=conf5011"));
assert.equal(r.status, 401);
r = await importar.onRequest(ctx("https://apurador.pages.dev/api/importar",
  { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));
assert.equal(r.status, 401);
r = await usuarios.onRequest(ctx("https://apurador.pages.dev/api/usuarios"));
assert.equal(r.status, 401);

// Logout limpa cookie com Secure (URL https) e HttpOnly.
r = await logout.onRequest(ctx("https://apurador.pages.dev/api/logout", { method: "POST" }));
assert.equal(r.status, 200);
const cookie = r.headers.get("set-cookie") || "";
assert.match(cookie, /apurador_sessao=;/);
assert.match(cookie, /HttpOnly/);
assert.match(cookie, /Secure/);

// JSON inválido -> 400, sem crash.
r = await login.onRequest(ctx("https://apurador.pages.dev/api/login",
  { method: "POST", headers: { "Content-Type": "application/json" }, body: "{quebrado" }));
assert.equal(r.status, 400);

console.log("cloudflare ok: bindings, sessão, cookie Secure, rotas fechadas");
