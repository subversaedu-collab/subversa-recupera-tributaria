import { exigirSessao } from "./auth.js";
import { supabase } from "./supabase.js";
import { lerEnv } from "./env.js";

// Gerenciamento de usuários de login (Supabase Auth Admin), só no servidor
// com SUPABASE_SERVICE_ROLE_KEY — a chave nunca vai ao navegador e a senha
// definida pelo admin não é logada nem devolvida.
//
// Papel: app_metadata.apurador_papel = "admin" | "operador".
// Bootstrap: enquanto NENHUM usuário estiver marcado como admin (e
// ADMIN_EMAILS não estiver configurada), qualquer sessão válida gerencia —
// é o estado inicial do Eduardo, único usuário. Ao marcar o primeiro admin
// (botão na tela) ou definir ADMIN_EMAILS no painel de deploy, a tela passa
// a exigir admin. Operador continua entrando e usando os demais módulos.
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BAN_LONGO = "876000h"; // ~100 anos = desativado até reativar

async function authAdmin(caminho, opcoes = {}) {
  const { url, key } = supabase(); // lança se service role não configurada
  const r = await fetch(`${url}/auth/v1/admin/${caminho}`, {
    ...opcoes,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(opcoes.headers || {}),
    },
  });
  const texto = await r.text();
  let dados = null;
  try { dados = texto ? JSON.parse(texto) : null; } catch { /* corpo não-JSON */ }
  if (!r.ok) {
    const msg = dados?.msg || dados?.message || dados?.error_description || `Supabase Auth Admin ${r.status}`;
    const erro = new Error(msg);
    erro.status = r.status;
    throw erro;
  }
  return dados;
}

async function listarTodos() {
  const todos = [];
  for (let pagina = 1; pagina <= 20; pagina++) {
    const dados = await authAdmin(`users?page=${pagina}&per_page=200`);
    const lote = dados?.users || [];
    todos.push(...lote);
    if (lote.length < 200) break;
  }
  return todos;
}

const papelDe = (u) => (u?.app_metadata?.apurador_papel === "admin" ? "admin" : "operador");
const desativado = (u) => Boolean(u?.banned_until && new Date(u.banned_until).getTime() > Date.now());

function publico(u, sessaoId) {
  return {
    id: u.id,
    email: u.email || null,
    nome: u.user_metadata?.nome || u.user_metadata?.full_name || null,
    papel: papelDe(u),
    ativo: !desativado(u),
    confirmado: Boolean(u.email_confirmed_at || u.confirmed_at),
    criado_em: u.created_at || null,
    ultimo_login: u.last_sign_in_at || null,
    voce: u.id === sessaoId,
  };
}

function emailsAdminEnv() {
  return new Set(String(lerEnv("ADMIN_EMAILS") || "")
    .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));
}

// Retorna { usuarios, podeGerenciar, bootstrap } ou null se já respondeu erro.
async function contexto(sessao, res) {
  const usuarios = await listarTodos();
  const envAdmins = emailsAdminEnv();
  const algumAdmin = usuarios.some((u) => papelDe(u) === "admin") || envAdmins.size > 0;
  const eu = usuarios.find((u) => u.id === sessao.id);
  const souAdmin = papelDe(eu) === "admin"
    || (sessao.email && envAdmins.has(String(sessao.email).toLowerCase()));
  if (algumAdmin && !souAdmin) {
    res.status(403).json({ erro: "gerenciamento de usuários é só para administradores" });
    return null;
  }
  return { usuarios, bootstrap: !algumAdmin };
}

function origemOk(req, res) {
  const origin = req.headers.origin, host = req.headers.host;
  if (origin && host) {
    try { if (new URL(origin).host !== host) throw new Error(); }
    catch { res.status(403).json({ erro: "origem não permitida" }); return false; }
  }
  return true;
}

export async function usuariosHandler(req, res) {
  const sessao = exigirSessao(req, res);
  if (!sessao) return;
  try {
    if (req.method === "GET") {
      const ctx = await contexto(sessao, res);
      if (!ctx) return;
      return res.status(200).json({
        usuarios: ctx.usuarios.map((u) => publico(u, sessao.id)),
        bootstrap: ctx.bootstrap,
      });
    }
    if (req.method !== "POST") return res.status(405).json({ erro: "GET ou POST" });
    if (!origemOk(req, res)) return;
    const ctx = await contexto(sessao, res);
    if (!ctx) return;
    const corpo = req.body || {};
    const acao = String(corpo.acao || "criar");

    if (acao === "criar") {
      const email = String(corpo.email || "").trim().toLowerCase();
      const senha = corpo.senha;
      const nome = String(corpo.nome || "").trim().slice(0, 120);
      const papel = corpo.papel === "admin" ? "admin" : "operador";
      if (!EMAIL_OK.test(email)) return res.status(400).json({ erro: "email inválido" });
      if (typeof senha !== "string" || senha.length < 8)
        return res.status(400).json({ erro: "senha inicial precisa de pelo menos 8 caracteres" });
      if (ctx.usuarios.some((u) => (u.email || "").toLowerCase() === email))
        return res.status(409).json({ erro: "já existe usuário com esse email" });
      const criado = await authAdmin("users", {
        method: "POST",
        body: JSON.stringify({
          email, password: senha, email_confirm: true,
          user_metadata: nome ? { nome } : {},
          app_metadata: { apurador_papel: papel },
        }),
      });
      return res.status(201).json({ usuario: publico(criado, sessao.id) });
    }

    const id = String(corpo.id || "");
    const alvo = ctx.usuarios.find((u) => u.id === id);
    if (!alvo) return res.status(404).json({ erro: "usuário não encontrado" });

    if (acao === "desativar" || acao === "reativar") {
      if (acao === "desativar" && id === sessao.id)
        return res.status(400).json({ erro: "você não pode desativar o próprio usuário" });
      const atualizado = await authAdmin(`users/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify({ ban_duration: acao === "desativar" ? BAN_LONGO : "none" }),
      });
      return res.status(200).json({ usuario: publico(atualizado, sessao.id) });
    }

    if (acao === "editar") {
      // Lápis da grade: nome, papel e, se informada, nova senha (reset pelo
      // admin). Email é o identificador de login e não muda por aqui.
      const nome = String(corpo.nome || "").trim().slice(0, 120);
      const papel = corpo.papel === "admin" ? "admin" : "operador";
      if (papel !== "admin" && id === sessao.id && papelDe(alvo) === "admin")
        return res.status(400).json({ erro: "você não pode tirar o próprio papel de admin" });
      const mudancas = {
        user_metadata: { ...(alvo.user_metadata || {}), nome: nome || null },
        app_metadata: { ...(alvo.app_metadata || {}), apurador_papel: papel },
      };
      if (corpo.senha) {
        if (typeof corpo.senha !== "string" || corpo.senha.length < 8)
          return res.status(400).json({ erro: "nova senha precisa de pelo menos 8 caracteres" });
        mudancas.password = corpo.senha;
      }
      const atualizado = await authAdmin(`users/${encodeURIComponent(id)}`, {
        method: "PUT", body: JSON.stringify(mudancas),
      });
      return res.status(200).json({ usuario: publico(atualizado, sessao.id) });
    }

    if (acao === "excluir") {
      // Lixeira da grade: exclusão definitiva no Auth (diferente de
      // desativar, que só bloqueia o login e pode reativar).
      if (id === sessao.id)
        return res.status(400).json({ erro: "você não pode excluir o próprio usuário" });
      await authAdmin(`users/${encodeURIComponent(id)}`, { method: "DELETE" });
      return res.status(200).json({ excluido: id });
    }

    if (acao === "papel") {
      const papel = corpo.papel === "admin" ? "admin" : "operador";
      if (papel !== "admin" && id === sessao.id)
        return res.status(400).json({ erro: "você não pode tirar o próprio papel de admin" });
      const atualizado = await authAdmin(`users/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify({
          app_metadata: { ...(alvo.app_metadata || {}), apurador_papel: papel },
        }),
      });
      return res.status(200).json({ usuario: publico(atualizado, sessao.id) });
    }

    return res.status(400).json({ erro: "ação desconhecida" });
  } catch (e) {
    const status = e.status === 422 ? 409 : 502;
    return res.status(status).json({ erro: e.message });
  }
}
