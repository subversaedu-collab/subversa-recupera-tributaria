import assert from "node:assert/strict";
process.env.SUPABASE_URL = "https://exemplo.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-de-teste-local";
process.env.SESSION_SECRET = "segredo-de-teste-local";
globalThis.fetch = async (url, opcoes) => {
  const corpo = JSON.parse(opcoes.body);
  const ok = corpo.email === "eduardo@exemplo.com" && corpo.password === "senha-de-teste-local";
  return { ok, status: ok ? 200 : 400, json: async () => ok ? { expires_in: 3600, user: { id: "user-123", email: corpo.email } } : { error: "invalid_grant" } };
};
const { handler } = await import("../netlify/functions/login.js");
const { handler: modulo } = await import("../netlify/functions/modulo.js");
let r = await modulo({ httpMethod: "GET", headers: {}, queryStringParameters: { nome: "conf5011" } });
assert.equal(r.statusCode, 401);
r = await handler({ httpMethod: "POST", headers: { "x-forwarded-proto": "https" }, body: JSON.stringify({ email: "eduardo@exemplo.com", senha: "senha-de-teste-local" }) });
assert.equal(r.statusCode, 200);
assert.match(r.headers["Set-Cookie"], /HttpOnly/);
assert.match(r.headers["Set-Cookie"], /Secure/);
console.log("netlify functions: login Supabase Auth e API fechada sem sessão OK");
