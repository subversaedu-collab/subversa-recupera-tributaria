// Cloudflare Pages Function: rota /api/login (lógica em lib/).
import { loginHandler } from "../../lib/login.js";
import { adaptarCloudflare } from "../../lib/cloudflare-adapter.js";

export const onRequest = adaptarCloudflare(loginHandler);
