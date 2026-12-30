import { rest } from "./supabase.js";
import { exigirSessao } from "./auth.js";
import { buscarDashboard } from "./dashboard.js";
import { buscarDetalhe } from "./detalhe.js";

// Leitura por módulo: uma view por card, buscada só ao clicar (lazy).
// POST nome=rubricas: CRUD manual do Cadastro_S1010 (criar/editar rubrica e
// triagem). Marcação manual grava triagem_manual=true e prevalece sobre
// qualquer reimportação/seed.
const VIEWS = {
  rubricas: "rubricas_s1010?select=ide_tab_rubr,cod_rubr,ini_valid,fim_valid,descricao,nat_rubr,tp_rubr,cod_inc_cp,triagem,triagem_manual&order=cod_rubr&limit=1000",
  conf5001: "vw_conferencia_s5001?select=*&order=competencia&limit=500",
  conf5011: "vw_conferencia_s5011?select=*&order=competencia",
  match: "vw_cpfs_match?select=*&order=competencia&limit=500",
  alertas: "alertas_importacao?select=tipo,detalhe,resolvido,criado_em&order=criado_em.desc&limit=200",
};
const TRIAGENS = new Set(["PRIORITARIA", "CONDICIONAL", "EXCLUIR", "REVISAR"]);

async function salvarRubrica(req, res) {
  const r = req.body?.rubrica || {};
  const ide = String(r.ide_tab_rubr || "").trim(), cod = String(r.cod_rubr || "").trim();
  const ini = String(r.ini_valid || "").trim();
  if (!ide || !cod || !/^\d{4}-(0[1-9]|1[0-2])$/.test(ini))
    return res.status(400).json({ erro: "informe ideTabRubr, codRubr e iniValid (AAAA-MM)" });
  const triagem = String(r.triagem || "").toUpperCase();
  const linha = {
    ide_tab_rubr: ide.slice(0, 20), cod_rubr: cod.slice(0, 60), ini_valid: ini,
    fim_valid: /^\d{4}-(0[1-9]|1[0-2])$/.test(r.fim_valid || "") ? r.fim_valid : null,
    descricao: r.descricao ? String(r.descricao).slice(0, 300) : null,
    nat_rubr: r.nat_rubr ? String(r.nat_rubr).slice(0, 20) : null,
    tp_rubr: r.tp_rubr ? String(r.tp_rubr).slice(0, 10) : null,
    cod_inc_cp: r.cod_inc_cp ? String(r.cod_inc_cp).slice(0, 10) : null,
    triagem: TRIAGENS.has(triagem) ? triagem : null,
    triagem_manual: true, atualizado_em: new Date().toISOString(),
  };
  const [gravada] = await rest("rubricas_s1010?on_conflict=ide_tab_rubr,cod_rubr,ini_valid", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(linha),
  });
  return res.status(200).json({ rubrica: gravada });
}

async function excluirRubrica(req, res) {
  // Lixeira da grade: exclui pela chave (ideTabRubr+codRubr+iniValid).
  // Reimportar/seed pode trazê-la de volta; itens já gravados não mudam.
  const r = req.body?.rubrica || {};
  const ide = String(r.ide_tab_rubr || "").trim(), cod = String(r.cod_rubr || "").trim();
  const ini = String(r.ini_valid || "").trim();
  if (!ide || !cod || !/^\d{4}-(0[1-9]|1[0-2])$/.test(ini))
    return res.status(400).json({ erro: "informe ideTabRubr, codRubr e iniValid (AAAA-MM)" });
  const filtro = `ide_tab_rubr=eq.${encodeURIComponent(ide)}`
    + `&cod_rubr=eq.${encodeURIComponent(cod)}&ini_valid=eq.${encodeURIComponent(ini)}`;
  const excluidas = await rest(`rubricas_s1010?${filtro}`, {
    method: "DELETE", headers: { Prefer: "return=representation" },
  });
  if (!excluidas?.length) return res.status(404).json({ erro: "rubrica não encontrada" });
  return res.status(200).json({ excluida: excluidas[0] });
}

export async function moduloHandler(req, res) {
  if (!exigirSessao(req, res)) return;
  const nome = req.query?.nome;
  const caminho = VIEWS[nome];
  if (!caminho && nome !== "dashboard" && nome !== "detalhe")
    return res.status(400).json({ erro: "módulo desconhecido" });
  try {
    if (req.method === "POST") {
      if (nome !== "rubricas") return res.status(405).json({ erro: "POST só no Cadastro S-1010" });
      const origin = req.headers.origin, host = req.headers.host;
      if (origin && host) {
        try { if (new URL(origin).host !== host) throw new Error(); }
        catch { return res.status(403).json({ erro: "origem não permitida" }); }
      }
      if (req.body?.acao === "excluir") return await excluirRubrica(req, res);
      return await salvarRubrica(req, res);
    }
    if (nome === "dashboard") return res.status(200).json({ modulo: nome, dashboard: await buscarDashboard() });
    if (nome === "detalhe") {
      const detalhe = await buscarDetalhe({
        origem: req.query?.origem,
        competencia: req.query?.competencia,
        cpfMascarado: req.query?.cpf,
      });
      return res.status(200).json({ modulo: nome, detalhe });
    }
    const linhas = await rest(caminho);
    return res.status(200).json({ modulo: nome, linhas });
  } catch (e) {
    return res.status(e.status || 502).json({ erro: e.message });
  }
}
