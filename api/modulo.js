import { rest } from "./_supabase.js";
import { exigirSessao } from "./_auth.js";

// Leitura por módulo: uma view por card, buscada só ao clicar (lazy).
const VIEWS = {
  rubricas: "rubricas_s1010?select=ide_tab_rubr,cod_rubr,ini_valid,fim_valid,descricao,nat_rubr,tp_rubr,cod_inc_cp,triagem&order=cod_rubr&limit=500",
  conf5001: "vw_conferencia_s5001?select=*&order=competencia&limit=500",
  conf5011: "vw_conferencia_s5011?select=*&order=competencia",
  match: "vw_cpfs_match?select=*&order=competencia&limit=500",
  alertas: "alertas_importacao?select=tipo,detalhe,resolvido,criado_em&order=criado_em.desc&limit=200",
};

export default async function handler(req, res) {
  if (!exigirSessao(req, res)) return;
  const nome = req.query?.nome;
  const caminho = VIEWS[nome];
  if (!caminho) return res.status(400).json({ erro: "módulo desconhecido" });
  try {
    const linhas = await rest(caminho);
    return res.status(200).json({ modulo: nome, linhas });
  } catch (e) {
    return res.status(502).json({ erro: e.message });
  }
}
