import { loginHandler } from "../../lib/login.js";
import { adaptar } from "../../lib/netlify-adapter.js";

export const handler = adaptar(loginHandler);
