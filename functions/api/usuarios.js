// Cloudflare Pages Function: rota /api/usuarios (lógica em lib/).
import { usuariosHandler } from "../../lib/usuarios.js";
import { adaptarCloudflare } from "../../lib/cloudflare-adapter.js";

export const onRequest = adaptarCloudflare(usuariosHandler);
