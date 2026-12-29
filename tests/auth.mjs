// Fluxo Supabase Auth email/senha com fetch stub, sem rede nem segredo real.
// Cobre login errado/certo, cookie HttpOnly com id/email, API fechada sem
// sessão, importar exigindo sessão (sem token no navegador), logout e 503 sem config.
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://exemplo.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-de-teste-local";
process.env.SESSION_SECRET = "segredo-de-teste-local";
process.env.IMPORT_TOKEN = "token-de-teste-local";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

let ultimaChamada = null;
globalThis.fetch = async (url, opcoes) => {
  ultimaChamada = { url, opcoes };
  const corpo = JSON.parse(opcoes.body);
  if (corpo.email === "eduardo@exemplo.com" && corpo.password === "senha-de-teste-local") {
    return { ok: true, status: 200, json: async () => ({ access_token: "token-supabase-nao-vai-ao-navegador", expires_in: 3600, user: { id: "user-123", email: corpo.email } }) };
  }
  return { ok: false, status: 400, json: async () => ({ error: "invalid_grant" }) };
};

const { default: login } = await import("../api/login.js");
const { default: logout } = await import("../api/logout.js");
const { default: modulo } = await import("../api/modulo.js");
const { default: importar } = await import("../api/importar.js");

function mockRes() {
  return { statusCode: null, corpo: null, headers: {},
    status(codigo) { this.statusCode = codigo; return this; },
    json(dados) { this.corpo = dados; return this; },
    setHeader(nome, valor) { this.headers[nome.toLowerCase()] = valor; } };
}
const req = (extra = {}) => ({ method: "GET", headers: {}, query: {}, body: {}, ...extra });

let res = mockRes();
await modulo(req({ query: { nome: "conf5011" } }), res);
assert.equal(res.statusCode, 401, "modulo sem sessão = 401");

res = mockRes();
await importar(req({ method: "POST", headers: { "x-import-token": "token-de-teste-local" } }), res);
assert.equal(res.statusCode, 401, "importar só com IMPORT_TOKEN, sem sessão = 401");

res = mockRes();
await login(req({ method: "POST", body: { email: "eduardo@exemplo.com", senha: "errada" } }), res);
assert.equal(res.statusCode, 401);
assert.equal(res.headers["set-cookie"], undefined);

res = mockRes();
await login(req({ method: "POST", body: { email: "Eduardo@Exemplo.com", senha: "senha-de-teste-local" } }), res);
assert.equal(res.statusCode, 200);
assert.equal(ultimaChamada.url, "https://exemplo.supabase.co/auth/v1/token?grant_type=password");
assert.equal(ultimaChamada.opcoes.headers.apikey, "anon-de-teste-local");
assert.equal(JSON.parse(ultimaChamada.opcoes.body).email, "eduardo@exemplo.com");
assert.equal(res.corpo.usuario.email, "eduardo@exemplo.com");
assert.ok(!JSON.stringify(res.corpo).includes("access_token"), "access token não vai ao navegador");
const setCookie = res.headers["set-cookie"];
assert.match(setCookie, /HttpOnly/);
assert.match(setCookie, /SameSite=Lax/);
const cookie = setCookie.split(";")[0];

res = mockRes();
await login(req(), res);
assert.deepEqual(res.corpo.configuracao, { SUPABASE_URL: true, SUPABASE_ANON_KEY: true, SESSION_SECRET: true });
assert.ok(!JSON.stringify(res.corpo).includes("anon-de-teste-local"), "diagnóstico não expõe valores");

res = mockRes();
await login(req({ headers: { cookie } }), res);
assert.equal(res.corpo.autenticado, true);
assert.equal(res.corpo.usuario.id, "user-123");

res = mockRes();
await modulo(req({ headers: { cookie }, query: { nome: "inexistente" } }), res);
assert.equal(res.statusCode, 400, "modulo com sessão passa da autenticação");

res = mockRes();
await modulo(req({ headers: { cookie: `${cookie}x` }, query: { nome: "conf5011" } }), res);
assert.equal(res.statusCode, 401, "cookie adulterado = 401");

res = mockRes();
await importar(req({ method: "POST", headers: { cookie } }), res);
assert.notEqual(res.statusCode, 401, "importar com sessão e sem token passa da autenticação");

res = mockRes();
await logout(req({ method: "POST", headers: { cookie } }), res);
assert.equal(res.statusCode, 200);
assert.match(res.headers["set-cookie"], /Max-Age=0/);

delete process.env.SUPABASE_ANON_KEY;
res = mockRes();
await login(req(), res);
assert.equal(res.corpo.configurado, false);
assert.deepEqual(res.corpo.configuracao, { SUPABASE_URL: true, SUPABASE_ANON_KEY: false, SESSION_SECRET: true });
res = mockRes();
await login(req({ method: "POST", body: { email: "a@b.com", senha: "qualquer" } }), res);
assert.equal(res.statusCode, 503, "sem SUPABASE_ANON_KEY = 503");

console.log("supabase auth: login email/senha, cookie HttpOnly, APIs fechadas e logout OK");
