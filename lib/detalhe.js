import { rest } from "./supabase.js";

// Popup analítico (mecânica da tabela dinâmica do Excel): registros que
// compõem o total da linha clicada, agregados por rubrica/tpValor.
// Nunca devolve CPF completo nem cpf_hash: a chave de busca é competência
// + CPF mascarado (ou só competência, no fechamento S-5011/dashboard).
const ORIGENS = new Set(["conf5001", "match", "conf5011", "dashboard"]);
// Mesma regra da base analítica (views/migrations): só estes codIncCP entram.
export const COD_INC_CP_BASE_ANALITICA = new Set(["11", "12", "13", "14", "21", "22"]);
export const codIncCpEntraBaseAnalitica = (v) => {
  const s = String(v ?? "").trim().replace(/\.0+$/, "");
  return COD_INC_CP_BASE_ANALITICA.has(/^\d{1,2}$/.test(s) ? s.padStart(2, "0") : s);
};
const num = (v) => Number(v || 0);
const arred = (v) => Math.round(v * 100) / 100;

function agruparItens(itens, rubricas) {
  const mapa = new Map();
  for (const i of itens) {
    const chave = [i.ide_tab_rubr || "", i.cod_rubr || "", i.cod_inc_cp || ""].join("|");
    const atual = mapa.get(chave) || {
      ide_tab_rubr: i.ide_tab_rubr, cod_rubr: i.cod_rubr,
      descricao: rubricas.get(`${i.rubrica_ide_tab || i.ide_tab_rubr}|${i.rubrica_cod || i.cod_rubr}|${i.rubrica_ini_valid || ""}`)
        || rubricas.get(`${i.ide_tab_rubr}|${i.cod_rubr}|`) || null,
      cod_inc_cp: i.cod_inc_cp,
      papel: codIncCpEntraBaseAnalitica(i.cod_inc_cp) ? "Base analítica" : "Não entra no total",
      itens: 0, valor_verba: 0, valor_tributado: 0,
    };
    atual.itens++;
    atual.valor_verba = arred(atual.valor_verba + num(i.valor_verba));
    atual.valor_tributado = arred(atual.valor_tributado + num(i.valor_tributado));
    mapa.set(chave, atual);
  }
  return [...mapa.values()].sort((a, b) => Math.abs(b.valor_verba) - Math.abs(a.valor_verba));
}

function agruparBases(bases) {
  const mapa = new Map();
  for (const b of bases) {
    const tpValor = Math.trunc(num(b.tp_valor));
    const atual = mapa.get(tpValor) || {
      tp_valor: tpValor,
      papel: tpValor === 11 ? "Base S-5001" : "Não entra no total",
      itens: 0, valor: 0,
    };
    atual.itens++;
    atual.valor = arred(atual.valor + num(b.valor));
    mapa.set(tpValor, atual);
  }
  return [...mapa.values()].sort((a, b) => a.tp_valor - b.tp_valor);
}

export async function buscarDetalhe({ origem, competencia, cpfMascarado }) {
  if (!ORIGENS.has(origem)) throw Object.assign(new Error("origem desconhecida"), { status: 400 });
  if (!/^\d{4}-(0[1-9]|1[0-2]|13)$/.test(competencia || ""))
    throw Object.assign(new Error("competência inválida"), { status: 400 });
  const porCpf = origem === "conf5001" || origem === "match";
  if (porCpf && !cpfMascarado)
    throw Object.assign(new Error("CPF mascarado é obrigatório nesta origem"), { status: 400 });

  const comp = encodeURIComponent(competencia);
  const filtroCpfItens = porCpf ? `&cpf_mascarado=eq.${encodeURIComponent(cpfMascarado)}` : "";
  const filtroCpfEvento = porCpf ? `&eventos_esocial.cpf_mascarado=eq.${encodeURIComponent(cpfMascarado)}` : "";
  const [itens, bases, fechamentos] = await Promise.all([
    rest(`itens_movimento?select=ide_tab_rubr,cod_rubr,rubrica_ide_tab,rubrica_cod,rubrica_ini_valid,cod_inc_cp,valor_verba,valor_tributado,eventos_esocial!inner(tipo_evento,vigente)`
      + `&competencia=eq.${comp}${filtroCpfItens}&eventos_esocial.vigente=is.true&limit=10000`),
    rest(`bases_s5001_tpvalor?select=tp_valor,valor,eventos_esocial!inner(tipo_evento,vigente,cpf_mascarado)`
      + `&competencia=eq.${comp}${filtroCpfEvento}&eventos_esocial.vigente=is.true&limit=10000`),
    porCpf ? Promise.resolve([]) : rest(
      `vw_conferencia_s5011?select=*&competencia=eq.${comp}`),
  ]);

  // Descrições do cadastro S-1010 (só das rubricas que aparecem).
  const codigos = [...new Set(itens.map((i) => i.rubrica_cod || i.cod_rubr).filter(Boolean))];
  const rubricas = new Map();
  if (codigos.length) {
    const lista = codigos.map((c) => `"${String(c).replaceAll('"', "")}"`).join(",");
    const linhas = await rest(
      `rubricas_s1010?select=ide_tab_rubr,cod_rubr,ini_valid,descricao&cod_rubr=in.(${encodeURIComponent(lista)})&limit=1000`);
    for (const r of linhas || []) {
      rubricas.set(`${r.ide_tab_rubr}|${r.cod_rubr}|${r.ini_valid}`, r.descricao);
      if (!rubricas.has(`${r.ide_tab_rubr}|${r.cod_rubr}|`))
        rubricas.set(`${r.ide_tab_rubr}|${r.cod_rubr}|`, r.descricao);
    }
  }

  const itensAgrupados = agruparItens(itens || [], rubricas);
  const basesAgrupadas = agruparBases(bases || []);
  return {
    origem, competencia,
    cpf_mascarado: porCpf ? cpfMascarado : null,
    itens: itensAgrupados,
    bases_s5001: basesAgrupadas,
    fechamento_s5011: fechamentos?.[0] || null,
    totais: {
      itens: itensAgrupados.reduce((s, i) => s + i.itens, 0),
      valor_verba: arred(itensAgrupados.reduce((s, i) => s + i.valor_verba, 0)),
      valor_tributado: arred(itensAgrupados.reduce((s, i) => s + i.valor_tributado, 0)),
      // Total da seção de itens: só codIncCP 11–14/21/22 (base analítica).
      itens_base_analitica: itensAgrupados
        .filter((i) => codIncCpEntraBaseAnalitica(i.cod_inc_cp))
        .reduce((s, i) => s + i.itens, 0),
      base_analitica: arred(itensAgrupados
        .filter((i) => codIncCpEntraBaseAnalitica(i.cod_inc_cp))
        .reduce((s, i) => s + i.valor_verba, 0)),
      valor_tributado_base_analitica: arred(itensAgrupados
        .filter((i) => codIncCpEntraBaseAnalitica(i.cod_inc_cp))
        .reduce((s, i) => s + i.valor_tributado, 0)),
      base_s5001_tp11: arred(basesAgrupadas
        .filter((b) => b.tp_valor === 11)
        .reduce((s, b) => s + b.valor, 0)),
    },
  };
}
