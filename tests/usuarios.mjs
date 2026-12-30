// Gerenciamento de usuários via Supabase Auth Admin com fetch stub:
// sessão obrigatória, bootstrap sem admin, trava quando há admin,
// criar/desativar/reativar/papel, service role só no servidor e senha
// nunca devolvida. Sem rede nem segredo real.
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://exemplo.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-de-teste-local";
process.env.SESSION_SECRET = "segredo-de-teste-local-usuarios";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-de-teste-local";
delete process.env.ADMIN_EMAILS;

let banco = [
  { id: "edu-1", email: "eduardo@exemplo.com", user_metadata: { nome: "Eduardo" },
    app_metadata: {}, email_confirmed_at: "2026-12-29T00:00:00Z",
    created_at: "2026-12-29T00:00:00Z", last_sign_in_at: "2026-12-30T10:00:00Z", banned_until: null },
];
const chamadas = [];
globalThis.fetch = async (url, opcoes = {}) => {
  chamadas.push({ url, opcoes });
  assert.match(opcoes.headers.Authorization, /^Bearer service-de-teste-local$/,
    "Auth Admin só com service role no servidor");
  const responder = (status, dados) => ({
    ok: status < 300, status,
    text: async () => JSON.stringify(dados),
    json: async () => dados,
  });
  if (url.includes("/auth/v1/admin/users?")) return responder(200, { users: banco });
  if (url.endsWith("/auth/v1/admin/users") && opcoes.method === "POST") {
    const corpo = JSON.parse(opcoes.body);
    const novo = { id: `user-${banco.length + 1}`, email: corpo.email,
      user_metadata: corpo.user_metadata, app_metadata: corpo.app_metadata,
      email_confirmed_at: "2026-12-30T11:00:00Z", created_at: "2026-12-30T11:00:00Z",
      last_sign_in_at: null, banned_until: null };
    banco.push(novo);
    return responder(201, novo);
  }
  const m = url.match(/\/auth\/v1\/admin\/users\/(.+)$/);
  if (m && opcoes.method === "DELETE") {
    banco = banco.filter((u) => u.id !== decodeURIComponent(m[1]));
    return responder(200, {});
  }
  if (m && opcoes.method === "PUT") {
    const alvo = banco.find((u) => u.id === decodeURIComponent(m[1]));
    const corpo = JSON.parse(opcoes.body);
    if (corpo.ban_duration) alvo.banned_until = corpo.ban_duration === "none" ? null : "2126-01-01T00:00:00Z";
    if (corpo.app_metadata) alvo.app_metadata = corpo.app_metadata;
    if (corpo.user_metadata) alvo.user_metadata = corpo.user_metadata;
    return responder(200, alvo);
  }
  return responder(404, { msg: "rota stub desconhecida" });
};

const { usuariosHandler } = await import("../lib/usuarios.js");
const { criarTokenSessao, COOKIE_SESSAO } = await import("../lib/auth.js");
const cookieDe = (id, email) => `${COOKIE_SESSAO}=${encodeURIComponent(criarTokenSessao({ id, email }).token)}`;
function mockRes() {
  return { statusCode: null, corpo: null, headers: {},
    status(c) { this.statusCode = c; return this; },
    json(d) { this.corpo = d; return this; },
    setHeader(n, v) { this.headers[n.toLowerCase()] = v; } };
}
const req = (extra = {}) => ({ method: "GET", headers: {}, query: {}, body: {}, ...extra });
const edu = { cookie: cookieDe("edu-1", "eduardo@exemplo.com") };

// Sem sessão: fechado.
let res = mockRes();
await usuariosHandler(req(), res);
assert.equal(res.statusCode, 401);

// Bootstrap: nenhum admin marcado -> sessão válida lista e gerencia.
res = mockRes();
await usuariosHandler(req({ headers: edu }), res);
assert.equal(res.statusCode, 200);
assert.equal(res.corpo.bootstrap, true);
assert.equal(res.corpo.usuarios[0].papel, "operador");
assert.equal(res.corpo.usuarios[0].voce, true);

// Criar operador com senha definida pelo admin; senha não volta.
res = mockRes();
await usuariosHandler(req({ method: "POST", headers: edu,
  body: { acao: "criar", nome: "Operadora", email: "Op@Exemplo.com", senha: "senha-inicial-123", papel: "operador" } }), res);
assert.equal(res.statusCode, 201);
assert.equal(res.corpo.usuario.email, "op@exemplo.com");
assert.ok(!JSON.stringify(res.corpo).includes("senha-inicial-123"), "senha não é devolvida");
const criacao = chamadas.find((c) => c.opcoes.method === "POST");
assert.equal(JSON.parse(criacao.opcoes.body).email_confirm, true);

// Duplicado e senha curta recusados.
res = mockRes();
await usuariosHandler(req({ method: "POST", headers: edu,
  body: { acao: "criar", email: "op@exemplo.com", senha: "outra-senha-123" } }), res);
assert.equal(res.statusCode, 409);
res = mockRes();
await usuariosHandler(req({ method: "POST", headers: edu,
  body: { acao: "criar", email: "nova@exemplo.com", senha: "curta" } }), res);
assert.equal(res.statusCode, 400);

// Desativar/reativar; não desativa a si mesmo.
const opId = banco.find((u) => u.email === "op@exemplo.com").id;
res = mockRes();
await usuariosHandler(req({ method: "POST", headers: edu, body: { acao: "desativar", id: opId } }), res);
assert.equal(res.corpo.usuario.ativo, false);
res = mockRes();
await usuariosHandler(req({ method: "POST", headers: edu, body: { acao: "reativar", id: opId } }), res);
assert.equal(res.corpo.usuario.ativo, true);
res = mockRes();
await usuariosHandler(req({ method: "POST", headers: edu, body: { acao: "desativar", id: "edu-1" } }), res);
assert.equal(res.statusCode, 400);

// Eduardo se marca admin: bootstrap acaba e operador perde a tela.
res = mockRes();
await usuariosHandler(req({ method: "POST", headers: edu, body: { acao: "papel", id: "edu-1", papel: "admin" } }), res);
assert.equal(res.corpo.usuario.papel, "admin");
res = mockRes();
await usuariosHandler(req({ headers: edu }), res);
assert.equal(res.corpo.bootstrap, false);
res = mockRes();
await usuariosHandler(req({ headers: { cookie: cookieDe(opId, "op@exemplo.com") } }), res);
assert.equal(res.statusCode, 403, "operador não gerencia usuários quando há admin");

// Origem estranha não muta.
res = mockRes();
await usuariosHandler(req({ method: "POST",
  headers: { ...edu, origin: "https://malicioso.example", host: "apurador.workers.dev" },
  body: { acao: "desativar", id: opId } }), res);
assert.equal(res.statusCode, 403);

// Editar (lápis): nome/papel/nova senha; senha não volta.
res = mockRes();
await usuariosHandler(req({ method: "POST", headers: edu,
  body: { acao: "editar", id: opId, nome: "Operadora Chefe", papel: "operador", senha: "nova-senha-456" } }), res);
assert.equal(res.statusCode, 200);
assert.equal(res.corpo.usuario.nome, "Operadora Chefe");
assert.ok(!JSON.stringify(res.corpo).includes("nova-senha-456"));

// Excluir (lixeira): definitivo; não exclui a si mesmo.
res = mockRes();
await usuariosHandler(req({ method: "POST", headers: edu, body: { acao: "excluir", id: "edu-1" } }), res);
assert.equal(res.statusCode, 400);
res = mockRes();
await usuariosHandler(req({ method: "POST", headers: edu, body: { acao: "excluir", id: opId } }), res);
assert.equal(res.statusCode, 200);
assert.equal(banco.some((u) => u.id === opId), false);

console.log("usuarios ok: sessão, bootstrap, admin, criar/desativar/reativar, sem vazar senha/chave");
