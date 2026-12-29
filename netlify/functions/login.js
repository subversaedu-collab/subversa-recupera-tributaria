import handler from "../../api/login.js";
import { adaptar } from "../../api/_netlify.js";
export const handlerNetlify = adaptar(handler);
export { handlerNetlify as handler };
