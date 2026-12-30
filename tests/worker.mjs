import assert from "node:assert/strict";
// process.env propositalmente errado/ausente: quem manda é o env do Worker.
process.env.SUPABASE_URL = "https://process-env-errado.supabase.co";
delete process.env.SUPABASE_ANON_KEY;
delete process.env.SESSION_SECRET;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const pedidosAssets = [];
const env = {
  SUPABASE_URL: "https://exemplo.supabase.co",
  SUPABASE_ANON_KEY: "anon-worker-teste",
  SESSION_SECRET: "segredo-worker-teste-com-mais-de-32-caracteres",
  SUPABASE_SERVICE_ROLE_KEY: "service-worker-teste",
  ASSETS: {
    async fetch(request) {
      pedidosAssets.push(new URL(request.url).pathname);
      return new Response("<html>apurador</html>", {
        headers: { "Content-Type": "text/html" },
      });
    },
  },
};

const worker = (await import("../src/worker.js")).default;
assert.equal(typeof worker.fetch, "function");
const chamar = (url, init = {}) => worker.fetch(new Request(url, init), env, {});

// GET /api/login enxerga as variáveis do binding, sem vazar valores.
let r = await chamar("https://apurador.workers.dev/api/login");
assert.equal(r.status, 200);
let corpo = await r.json();
assert.equal(corpo.configurado, true);
assert.deepEqual(corpo.configuracao,
  { SUPABASE_URL: true, SUPABASE_ANON_KEY: true, SESSION_SECRET: true });
assert.equal(corpo.autenticado, false);

// Sem sessão, módulo e importação continuam fechados.
r = await chamar("https://apurador.workers.dev/api/modulo?nome=conf5011");
assert.equal(r.status, 401);
r = await chamar("https://apurador.workers.dev/api/importar",
  { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
assert.equal(r.status, 401);
r = await chamar("https://apurador.workers.dev/api/usuarios");
assert.equal(r.status, 401);

// Logout limpa cookie com Secure (URL https) e HttpOnly.
r = await chamar("https://apurador.workers.dev/api/logout", { method: "POST" });
assert.equal(r.status, 200);
const cookie = r.headers.get("set-cookie") || "";
assert.match(cookie, /apurador_sessao=;/);
assert.match(cookie, /HttpOnly/);
assert.match(cookie, /Secure/);

// JSON inválido -> 400, sem crash.
r = await chamar("https://apurador.workers.dev/api/login",
  { method: "POST", headers: { "Content-Type": "application/json" }, body: "{quebrado" });
assert.equal(r.status, 400);

// Rota /api desconhecida -> 404 JSON, sem cair nos assets.
r = await chamar("https://apurador.workers.dev/api/nao-existe");
assert.equal(r.status, 404);
assert.deepEqual(pedidosAssets, []);

// Fora de /api/*, quem responde é o binding ASSETS (public/).
r = await chamar("https://apurador.workers.dev/");
assert.equal(r.status, 200);
assert.match(await r.text(), /apurador/);
r = await chamar("https://apurador.workers.dev/app.js");
assert.equal(r.status, 200);
assert.deepEqual(pedidosAssets, ["/", "/app.js"]);

console.log("worker ok: rotas /api, bindings, sessão, assets ASSETS");
