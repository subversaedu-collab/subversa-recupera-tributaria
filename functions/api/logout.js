// Cloudflare Pages Function: rota /api/logout (lógica em lib/).
import { logoutHandler } from "../../lib/logout.js";
import { adaptarCloudflare } from "../../lib/cloudflare-adapter.js";

export const onRequest = adaptarCloudflare(logoutHandler);
