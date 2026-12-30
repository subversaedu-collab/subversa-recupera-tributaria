import { usuariosHandler } from "../../lib/usuarios.js";
import { adaptar } from "../../lib/netlify-adapter.js";

export const handler = adaptar(usuariosHandler);
