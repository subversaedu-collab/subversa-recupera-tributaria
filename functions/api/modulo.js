// Cloudflare Pages Function: rota /api/modulo (lógica em lib/).
import { moduloHandler } from "../../lib/modulo.js";
import { adaptarCloudflare } from "../../lib/cloudflare-adapter.js";

export const onRequest = adaptarCloudflare(moduloHandler);
