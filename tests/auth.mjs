// Fluxo da senha provisória, sem segredo real: senha de teste só aqui.
// Cobre login errado/certo, cookie HttpOnly, API fechada sem sessão,
// importar exigindo sessão + IMPORT_TOKEN e logout limpando o cookie.
import assert from "node:assert/strict";

process.env.APP_PASSWORD = "senha-de-teste-local";
process.env.IMPORT_TOKEN = "token-de-teste-local";
delete process.env.SESSION_SECRET;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const { default: login } = await import("../api/login.js");
const { default: logout } = await import("../api/logout.js");
const { default: modulo } = await import("../api/modulo.js");
const { default: importar } = await import("../api/importar.js");

function mockRes() {
  return {
    statusCode: null,
    corpo: null,
    headers: {},
    status(codigo) { this.statusCode = codigo; return this; },
    json(dados) { this.corpo = dados; return this; },
    setHeader(nome, valor) { this.headers[nome.toLowerCase()] = valor; },
  };
}
const req = (extra = {}) => ({ method: "GET", headers: {}, query: {}, body: {}, ...extra });

// Sem sessão, módulo e importar ficam fechados.
let res = mockRes();
await modulo(req({ query: { nome: "conf5011" } }), res);
assert.equal(res.statusCode, 401, "modulo sem sessão = 401");

res = mockRes();
await importar(req({ method: "POST", headers: { "x-import-token": "token-de-teste-local" } }), res);
assert.equal(res.statusCode, 401, "importar só com IMPORT_TOKEN, sem sessão = 401");

// Senha errada não emite cookie.
res = mockRes();
await login(req({ method: "POST", body: { senha: "errada" } }), res);
assert.equal(res.statusCode, 401);
assert.equal(res.headers["set-cookie"], undefined);

// Senha certa emite cookie HttpOnly assinado.
res = mockRes();
await login(req({ method: "POST", body: { senha: "senha-de-teste-local" } }), res);
assert.equal(res.statusCode, 200);
const setCookie = res.headers["set-cookie"];
assert.match(setCookie, /HttpOnly/);
assert.match(setCookie, /SameSite=Lax/);
const cookie = setCookie.split(";")[0];

// Com sessão, o módulo passa da porta (400 = módulo desconhecido, sem rede).
res = mockRes();
await modulo(req({ headers: { cookie }, query: { nome: "inexistente" } }), res);
assert.equal(res.statusCode, 400, "modulo com sessão passa da autenticação");

// Cookie adulterado volta a fechar.
res = mockRes();
await modulo(req({ headers: { cookie: `${cookie}x` }, query: { nome: "conf5011" } }), res);
assert.equal(res.statusCode, 401, "cookie adulterado = 401");

// Com sessão mas sem IMPORT_TOKEN, importar continua fechado.
res = mockRes();
await importar(req({ method: "POST", headers: { cookie } }), res);
assert.equal(res.statusCode, 401, "importar com sessão e sem token = 401");

// Logout limpa o cookie.
res = mockRes();
await logout(req({ method: "POST", headers: { cookie } }), res);
assert.equal(res.statusCode, 200);
assert.match(res.headers["set-cookie"], /Max-Age=0/);

// Sem APP_PASSWORD configurada, login responde 503 e nada abre.
delete process.env.APP_PASSWORD;
res = mockRes();
await login(req({ method: "POST", body: { senha: "qualquer" } }), res);
assert.equal(res.statusCode, 503, "sem APP_PASSWORD = 503");

console.log("auth provisória: login, cookie HttpOnly, APIs fechadas e logout OK");
