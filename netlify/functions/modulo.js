import handler from "../../api/modulo.js";
import { adaptar } from "../../api/_netlify.js";
export const handlerNetlify = adaptar(handler);
export { handlerNetlify as handler };
