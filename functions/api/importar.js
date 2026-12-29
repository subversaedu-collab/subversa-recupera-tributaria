// Cloudflare Pages Function: rota /api/importar (lógica em lib/).
import { importarHandler } from "../../lib/importar.js";
import { adaptarCloudflare } from "../../lib/cloudflare-adapter.js";

export const onRequest = adaptarCloudflare(importarHandler);
