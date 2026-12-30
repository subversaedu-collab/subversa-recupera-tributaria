import assert from "node:assert/strict";
process.env.SUPABASE_URL = "https://process-env-errado.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-process-env-errada";
const envNetlify = {
  SUPABASE_URL: "https://exemplo.supabase.co",
  SUPABASE_ANON_KEY: "anon-de-teste-local",
};
globalThis.Netlify = { env: { get: (nome) => envNetlify[nome] } };
process.env.SESSION_SECRET = "segredo-de-teste-local";
let ultimaChamada = null;
globalThis.fetch = async (url, opcoes) => {
  ultimaChamada = { url, opcoes };
  const corpo = JSON.parse(opcoes.body);
  const ok = corpo.email === "eduardo@exemplo.com" && corpo.password === "senha-de-teste-local";
  return { ok, status: ok ? 200 : 400, json: async () => ok ? { expires_in: 3600, user: { id: "user-123", email: corpo.email } } : { error: "invalid_grant" } };
};
const { handler } = await import("../netlify/functions/login.js");
const { handler: modulo } = await import("../netlify/functions/modulo.js");
const { handler: logout } = await import("../netlify/functions/logout.js");
const { handler: importar } = await import("../netlify/functions/importar.js");
const { handler: usuarios } = await import("../netlify/functions/usuarios.js");
for (const [nome, fn] of Object.entries({ login: handler, modulo, logout, importar, usuarios })) {
  assert.equal(typeof fn, "function", `netlify/functions/${nome}.js exporta handler função`);
}
let r = await handler({ httpMethod: "GET", headers: {} });
assert.equal(r.statusCode, 200);
assert.deepEqual(JSON.parse(r.body).configuracao, { SUPABASE_URL: true, SUPABASE_ANON_KEY: true, SESSION_SECRET: true });
assert.ok(!r.body.includes("anon-de-teste-local"), "diagnóstico Netlify não expõe valores");
r = await modulo({ httpMethod: "GET", headers: {}, queryStringParameters: { nome: "conf5011" } });
assert.equal(r.statusCode, 401);
r = await usuarios({ httpMethod: "GET", headers: {} });
assert.equal(r.statusCode, 401);
r = await handler({ httpMethod: "POST", headers: { "x-forwarded-proto": "https" }, body: JSON.stringify({ email: "eduardo@exemplo.com", senha: "senha-de-teste-local" }) });
assert.equal(r.statusCode, 200);
assert.match(r.headers["Set-Cookie"], /HttpOnly/);
assert.match(r.headers["Set-Cookie"], /Secure/);
assert.equal(ultimaChamada.url, "https://exemplo.supabase.co/auth/v1/token?grant_type=password", "Netlify.env.get tem precedência");
assert.equal(ultimaChamada.opcoes.headers.apikey, "anon-de-teste-local");
console.log("netlify functions: login Supabase Auth e API fechada sem sessão OK");
