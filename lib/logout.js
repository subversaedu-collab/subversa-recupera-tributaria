import { cookieLogout } from "./auth.js";

export async function logoutHandler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erro: "POST" });
  res.setHeader("Set-Cookie", cookieLogout(req));
  return res.status(200).json({ autenticado: false });
}
