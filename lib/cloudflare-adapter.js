// Adaptador Cloudflare (Worker src/worker.js e Pages Functions) ->
// handlers lib/* (mesma lógica de Netlify/Vercel). context.env traz as
// variáveis (bindings); o cookie
// de sessão sai em Set-Cookie com Secure porque a URL é https.
import { definirEnvCloudflare } from "./env.js";

export function adaptarCloudflare(handler) {
  return async (context) => {
    definirEnvCloudflare(context.env);
    const request = context.request;
    const url = new URL(request.url);
    let body = {};
    if (request.method !== "GET" && request.method !== "HEAD") {
      const texto = await request.text();
      if (texto) {
        try { body = JSON.parse(texto); }
        catch {
          return new Response(JSON.stringify({ erro: "JSON inválido" }),
            { status: 400, headers: { "Content-Type": "application/json" } });
        }
      }
    }
    const headers = {};
    for (const [k, v] of request.headers) headers[k.toLowerCase()] = v;
    headers.host = url.host;
    headers["x-forwarded-proto"] = url.protocol.replace(":", "");
    const req = {
      method: request.method, headers,
      query: Object.fromEntries(url.searchParams), body,
    };
    const res = {
      statusCode: 200, corpo: null, headers: {},
      status(c) { this.statusCode = c; return this; },
      json(d) { this.corpo = d; return this; },
      setHeader(n, v) { this.headers[n] = v; },
    };
    await handler(req, res);
    return new Response(JSON.stringify(res.corpo ?? {}), {
      status: res.statusCode,
      headers: { "Content-Type": "application/json", ...res.headers },
    });
  };
}
