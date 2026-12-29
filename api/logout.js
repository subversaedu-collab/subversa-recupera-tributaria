import { cookieLogout } from "./_auth.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erro: "POST" });
  res.setHeader("Set-Cookie", cookieLogout(req));
  return res.status(200).json({ autenticado: false });
}
