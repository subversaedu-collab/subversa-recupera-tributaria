import { logoutHandler } from "../../lib/logout.js";
import { adaptar } from "../../lib/netlify-adapter.js";

export const handler = adaptar(logoutHandler);
