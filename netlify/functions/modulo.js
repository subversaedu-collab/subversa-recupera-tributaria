import { moduloHandler } from "../../lib/modulo.js";
import { adaptar } from "../../lib/netlify-adapter.js";

export const handler = adaptar(moduloHandler);
