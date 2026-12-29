// Adaptador Netlify Functions -> handlers lib/* (mesma lógica da Vercel).
export function adaptar(handler) {
  return async (event) => {
    let body = {};
    if (event.body) {
      try { body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body); }
      catch { return { statusCode: 400, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ erro: "JSON inválido" }) }; }
    }
    const headers = {};
    for (const [k, v] of Object.entries(event.headers || {})) headers[k.toLowerCase()] = v;
    const req = { method: event.httpMethod, headers, query: event.queryStringParameters || {}, body };
    const res = {
      statusCode: 200, corpo: null, headers: {},
      status(c) { this.statusCode = c; return this; },
      json(d) { this.corpo = d; return this; },
      setHeader(n, v) { this.headers[n] = v; },
    };
    await handler(req, res);
    return { statusCode: res.statusCode, headers: { "Content-Type": "application/json", ...res.headers }, body: JSON.stringify(res.corpo ?? {}) };
  };
}
