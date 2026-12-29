import { importarHandler } from "../../lib/importar.js";
import { adaptar } from "../../lib/netlify-adapter.js";

export const handler = adaptar(importarHandler);
