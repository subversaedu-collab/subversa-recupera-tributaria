// Cloudflare Worker (fluxo novo Workers & Pages): as rotas /api/* usam os
// mesmos handlers lib/* do Netlify/Pages Functions; todo o resto é servido
// pelos static assets de public/ via binding ASSETS (wrangler.toml).
// Deploy command no painel permanece: npx wrangler deploy
import { loginHandler } from "../lib/login.js";
import { logoutHandler } from "../lib/logout.js";
import { moduloHandler } from "../lib/modulo.js";
import { importarHandler } from "../lib/importar.js";
import { usuariosHandler } from "../lib/usuarios.js";
import { adaptarCloudflare } from "../lib/cloudflare-adapter.js";

const ROTAS_API = new Map([
  ["/api/login", adaptarCloudflare(loginHandler)],
  ["/api/logout", adaptarCloudflare(logoutHandler)],
  ["/api/modulo", adaptarCloudflare(moduloHandler)],
  ["/api/importar", adaptarCloudflare(importarHandler)],
  ["/api/usuarios", adaptarCloudflare(usuariosHandler)],
]);

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const handler = ROTAS_API.get(pathname);
    if (handler) return handler({ request, env, ctx });
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return new Response(JSON.stringify({ erro: "rota não encontrada" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (!env?.ASSETS?.fetch) {
      return new Response("assets não configurados", { status: 503 });
    }
    return env.ASSETS.fetch(request);
  },
};
