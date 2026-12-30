// CRUD de rubricas S-1010 (padrão grade AÇÃO): excluir pela chave com
// sessão obrigatória e checagem de Origin; salvar continua funcionando.
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://exemplo.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-de-teste-local";
process.env.SESSION_SECRET = "segredo-de-teste-local-rubricas";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-de-teste-local";

const chamadas = [];
globalThis.fetch = async (url, opcoes = {}) => {
  chamadas.push({ url, opcoes });
  const responder = (dados) => ({
    ok: true, status: 200,
    text: async () => JSON.stringify(dados),
    json: async () => dados,
  });
  if (opcoes.method === "DELETE") {
    return responder(url.includes("cod_rubr=eq.1000")
      ? [{ ide_tab_rubr: "1", cod_rubr: "1000", ini_valid: "2024-01" }] : []);
  }
  return responder([{ ide_tab_rubr: "1", cod_rubr: "1000", ini_valid: "2024-01" }]);
};

const { moduloHandler } = await import("../lib/modulo.js");
const { criarTokenSessao, COOKIE_SESSAO } = await import("../lib/auth.js");
const cookie = `${COOKIE_SESSAO}=${encodeURIComponent(criarTokenSessao({ id: "edu-1", email: "eduardo@exemplo.com" }).token)}`;
function mockRes() {
  return { statusCode: null, corpo: null, headers: {},
    status(c) { this.statusCode = c; return this; },
    json(d) { this.corpo = d; return this; },
    setHeader(n, v) { this.headers[n.toLowerCase()] = v; } };
}
const req = (extra = {}) => ({ method: "POST", headers: { cookie }, query: { nome: "rubricas" }, body: {}, ...extra });
const chave = { ide_tab_rubr: "1", cod_rubr: "1000", ini_valid: "2024-01" };

// Sem sessão: fechado.
let res = mockRes();
await moduloHandler(req({ headers: {}, body: { acao: "excluir", rubrica: chave } }), res);
assert.equal(res.statusCode, 401);

// Origem estranha não exclui.
res = mockRes();
await moduloHandler(req({
  headers: { cookie, origin: "https://malicioso.example", host: "apurador.workers.dev" },
  body: { acao: "excluir", rubrica: chave },
}), res);
assert.equal(res.statusCode, 403);

// Excluir pela chave completa.
res = mockRes();
await moduloHandler(req({ body: { acao: "excluir", rubrica: chave } }), res);
assert.equal(res.statusCode, 200);
assert.equal(res.corpo.excluida.cod_rubr, "1000");
const del = chamadas.find((c) => c.opcoes.method === "DELETE");
assert.match(del.url, /ide_tab_rubr=eq\.1&cod_rubr=eq\.1000&ini_valid=eq\.2024-01/);

// Inexistente -> 404; chave incompleta -> 400.
res = mockRes();
await moduloHandler(req({ body: { acao: "excluir", rubrica: { ...chave, cod_rubr: "9999" } } }), res);
assert.equal(res.statusCode, 404);
res = mockRes();
await moduloHandler(req({ body: { acao: "excluir", rubrica: { cod_rubr: "1000" } } }), res);
assert.equal(res.statusCode, 400);

console.log("rubricas crud ok: excluir pela chave, sessão e origem protegidas");
