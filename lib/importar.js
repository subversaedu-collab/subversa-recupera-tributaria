import { rest } from "./supabase.js";
import { exigirSessao } from "./auth.js";
import { buscarRubrica, indiceRubricas, normCodInc } from "../public/parser.js";

// Gravação de agregados processados no navegador. XML bruto nunca entra,
// CPF só hash + máscara, nenhuma chave/token vai ao navegador: a porta é a
// sessão Supabase Auth (cookie HttpOnly SameSite=Lax + checagem de Origin).
// O IMPORT_TOKEN foi aposentado nesta rota — token no navegador seria
// exposição, e a sessão já autentica o operador.
// Protocolo é o índice único: upsert em lote, sem duplicar e sem zerar a
// base antiga; reprocessar substitui os filhos do evento.
// Fluxo em chunks: 1ª chamada cria o lote (+ rubricas), seguintes mandam
// eventos com lote_id, última finaliza com alertas e contagens.
const TIPOS = new Set(["S-1010", "S-1200", "S-2299", "S-2399", "S-3000", "S-5001", "S-5011"]);
const TRIAGENS = new Set(["PRIORITARIA", "CONDICIONAL", "EXCLUIR", "REVISAR"]);
const MAX_EVENTOS = 200, MAX_RUBRICAS = 2000, MAX_ALERTAS = 1000;
// Cloudflare Worker (plano gratuito) limita subrequests por invocação:
// nada de N+1. Filtros in.() em lotes curtos para a URL não estourar.
const LOTE_FILTRO = 50;
const lotes = (lista, n = LOTE_FILTRO) => {
  const saida = [];
  for (let i = 0; i < lista.length; i += n) saida.push(lista.slice(i, i + n));
  return saida;
};
const filtroIn = (valores) => `in.(${valores.map((v) => `"${String(v).replaceAll('"', "")}"`).join(",")})`;

const txt = (v, max = 200) => (v == null ? null : String(v).slice(0, max) || null);
const numero = (v) => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : null);
const competenciaOk = (v) => v == null || /^\d{4}-(0[1-9]|1[0-3])$/.test(v);
const hashOk = (v) => v == null || /^[0-9a-f]{64}$/i.test(v);
const mascaraOk = (v) => v == null || /^\*\*\*\.\d{3}\.\*\*\*-\*\*$/.test(v) || v === "***.***.***-**";

function rubricaLimpa(r) {
  if (!r?.ide_tab_rubr || !r?.cod_rubr || !competenciaOk(r.ini_valid) || !r.ini_valid) return null;
  return {
    ide_tab_rubr: txt(r.ide_tab_rubr, 20), cod_rubr: txt(r.cod_rubr, 60),
    ini_valid: r.ini_valid, fim_valid: competenciaOk(r.fim_valid) ? r.fim_valid : null,
    descricao: txt(r.descricao, 300), nat_rubr: txt(r.nat_rubr, 20),
    tp_rubr: txt(r.tp_rubr, 10), cod_inc_cp: txt(r.cod_inc_cp, 10),
    triagem: TRIAGENS.has(r.triagem) ? r.triagem : null,
  };
}
function eventoLimpo(ev) {
  if (!TIPOS.has(ev?.tipo_evento) || !ev?.protocolo || !competenciaOk(ev.competencia)
    || !hashOk(ev.cpf_hash) || !mascaraOk(ev.cpf_mascarado)) return null;
  const itens = (Array.isArray(ev.itens) ? ev.itens : []).slice(0, 5000)
    .filter((i) => competenciaOk(i.competencia) && hashOk(i.cpf_hash) && mascaraOk(i.cpf_mascarado))
    .map((i) => ({
      competencia: i.competencia, cpf_hash: i.cpf_hash, cpf_mascarado: i.cpf_mascarado,
      ide_tab_rubr: txt(i.ide_tab_rubr, 20), cod_rubr: txt(i.cod_rubr, 60),
      ini_valid_rubr: competenciaOk(i.ini_valid_rubr) ? i.ini_valid_rubr : null,
      rubrica_ide_tab: txt(i.rubrica_ide_tab, 20), rubrica_cod: txt(i.rubrica_cod, 60),
      rubrica_ini_valid: competenciaOk(i.rubrica_ini_valid) ? i.rubrica_ini_valid : null,
      cod_inc_cp: txt(i.cod_inc_cp, 10),
      valor_verba: numero(i.valor_verba) ?? 0, valor_tributado: numero(i.valor_tributado) ?? 0,
    }));
  // Defesa no servidor: mesmo tpValor repetido no evento soma numa linha só
  // (unique evento_id+tp_valor), mesmo se vier de cliente/estado antigo.
  const basesMapa = new Map();
  for (const b of (Array.isArray(ev.bases) ? ev.bases : []).slice(0, 1000)) {
    if (!competenciaOk(b.competencia) || !hashOk(b.cpf_hash) || !Number.isInteger(b.tp_valor)) continue;
    const antiga = basesMapa.get(b.tp_valor);
    if (antiga) {
      antiga.valor = numero(antiga.valor + (numero(b.valor) ?? 0)) ?? 0;
      antiga.conhecido = antiga.conhecido && b.conhecido !== false;
    } else basesMapa.set(b.tp_valor, { competencia: b.competencia, cpf_hash: b.cpf_hash, tp_valor: b.tp_valor, valor: numero(b.valor) ?? 0, conhecido: b.conhecido !== false });
  }
  const bases = [...basesMapa.values()];
  const f = ev.fechamento;
  const fechamento = f && competenciaOk(f.competencia) ? {
    competencia: f.competencia, base_patronal: numero(f.base_patronal),
    patronal_total: numero(f.patronal_total), rat_ajustado: numero(f.rat_ajustado),
    terceiros: numero(f.terceiros), vr_sal_fam: numero(f.vr_sal_fam),
    vr_sal_mat: numero(f.vr_sal_mat), vr_sal_pat: numero(f.vr_sal_pat),
    segurados_1082_1099: numero(f.segurados_1082_1099),
    aliq_rat: numero(f.aliq_rat), fap: numero(f.fap), darf: numero(f.darf),
    vigente: f.vigente === true,
  } : null;
  return {
    evento: {
      tipo_evento: ev.tipo_evento, protocolo: txt(ev.protocolo, 120),
      competencia: ev.competencia || null, cpf_hash: ev.cpf_hash || null,
      cpf_mascarado: ev.cpf_mascarado || null, vigente: ev.vigente !== false,
      substitui_protocolo: txt(ev.substitui_protocolo, 120),
    },
    itens, bases, fechamento,
  };
}

async function gravarRubricas(rubricas) {
  // ON CONFLICT não aceita a mesma chave duas vezes no mesmo lote: última vence.
  const limpas = [...new Map(rubricas.map(rubricaLimpa).filter(Boolean)
    .map((r) => [`${r.ide_tab_rubr}|${r.cod_rubr}|${r.ini_valid}`, r])).values()];
  if (!limpas.length) return 0;
  // Marcação manual prevalece: rubrica com triagem_manual não tem a
  // triagem sobrescrita pela importação (seed/XML/cadastro).
  const existentes = await rest("rubricas_s1010?select=ide_tab_rubr,cod_rubr,ini_valid,triagem_manual&limit=5000");
  const manuais = new Set((existentes || []).filter((r) => r.triagem_manual)
    .map((r) => `${r.ide_tab_rubr}|${r.cod_rubr}|${r.ini_valid}`));
  const comTriagem = [], semTriagem = [];
  for (const r of limpas) {
    const chave = `${r.ide_tab_rubr}|${r.cod_rubr}|${r.ini_valid}`;
    if (manuais.has(chave) || !r.triagem) { const { triagem, ...resto } = r; semTriagem.push(resto); }
    else comTriagem.push(r);
  }
  for (const lote of [comTriagem, semTriagem]) {
    if (!lote.length) continue;
    await rest("rubricas_s1010?on_conflict=ide_tab_rubr,cod_rubr,ini_valid", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(lote),
    });
  }
  return limpas.length;
}


// Cadastro pode ter entrado só pelo seed SQL (470 rubricas no banco) e a
// reimportação ser só de XMLs: o parser no navegador não conhece essas
// rubricas e manda cod_inc_cp nulo. O servidor resolve pelo cadastro que
// já está no Supabase (vigente/sem-data/só-código/férias-F), para a
// analítica não zerar. Rubrica do próprio lote já foi gravada antes.
async function resolverItensPeloCadastro(limpos) {
  // Resolve TODOS os itens, não só os nulos: rubrica futura dos XMLs
  // (ex.: iniValid 2026-11, codIncCP 11) não pode valer para competência
  // anterior quando o cadastro tem a versão vigente (codIncCP 00).
  const pendentes = [];
  for (const e of limpos) for (const i of e.itens) pendentes.push(i);
  if (!pendentes.length) return 0;
  const rubricas = await rest(
    "rubricas_s1010?select=ide_tab_rubr,cod_rubr,ini_valid,fim_valid,cod_inc_cp&limit=5000");
  if (!rubricas?.length) return 0;
  const indice = indiceRubricas(rubricas);
  let resolvidos = 0;
  for (const i of pendentes) {
    const achado = buscarRubrica(indice, `${i.ide_tab_rubr}|${i.cod_rubr}`, i.competencia);
    if (!achado?.rub) continue;
    const codInc = normCodInc(achado.rub.cod_inc_cp) || null;
    if (!codInc) continue;
    i.cod_inc_cp = codInc;
    i.ini_valid_rubr = achado.rub.ini_valid;
    i.rubrica_ide_tab = achado.rub.ide_tab_rubr;
    i.rubrica_cod = achado.rub.cod_rubr;
    i.rubrica_ini_valid = achado.rub.ini_valid;
    resolvidos++;
  }
  return resolvidos;
}

async function gravarEventos(loteId, eventosBrutos) {
  // Mesmo protocolo repetido no chunk (lote parcial/reimportação): última
  // versão vence e os filhos são gravados uma vez só, sem duplicar soma.
  const limpos = [...new Map(eventosBrutos.map(eventoLimpo).filter(Boolean)
    .map((e) => [`${e.evento.tipo_evento}|${e.evento.protocolo}`, e])).values()];
  if (!limpos.length) return { gravados: 0, ignorados: eventosBrutos.length };
  const itensResolvidosCadastro = await resolverItensPeloCadastro(limpos);
  const gravados = await rest("eventos_esocial?on_conflict=tipo_evento,protocolo", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(limpos.map((e) => ({ ...e.evento, lote_id: loteId }))),
  });
  const idPorChave = new Map((gravados || []).map((g) => [`${g.tipo_evento}|${g.protocolo}`, g.id]));
  const ids = [...idPorChave.values()];
  // Reprocessar substitui os filhos, sem duplicar. Só apaga da tabela que
  // o chunk pode ter, em lotes de ids (URL curta, poucas subrequests).
  const tabelasFilhas = [
    ...(limpos.some((e) => e.itens.length || ["S-1200", "S-2299", "S-2399"].includes(e.evento.tipo_evento)) ? ["itens_movimento"] : []),
    ...(limpos.some((e) => e.bases.length || e.evento.tipo_evento === "S-5001") ? ["bases_s5001_tpvalor"] : []),
    ...(limpos.some((e) => e.fechamento || e.evento.tipo_evento === "S-5011") ? ["fechamentos_s5011"] : []),
  ];
  for (const tabela of tabelasFilhas)
    for (const loteIds of lotes(ids))
      await rest(`${tabela}?evento_id=${filtroIn(loteIds)}`, { method: "DELETE" });
  const itens = [], bases = [], fechamentos = [];
  for (const e of limpos) {
    const id = idPorChave.get(`${e.evento.tipo_evento}|${e.evento.protocolo}`);
    if (!id) continue;
    itens.push(...e.itens.map((i) => ({ ...i, evento_id: id })));
    bases.push(...e.bases.map((b) => ({ ...b, evento_id: id })));
    if (e.fechamento) fechamentos.push({ ...e.fechamento, evento_id: id });
  }
  for (let i = 0; i < itens.length; i += 1000)
    await rest("itens_movimento", { method: "POST", body: JSON.stringify(itens.slice(i, i + 1000)) });
  for (let i = 0; i < bases.length; i += 1000)
    await rest("bases_s5001_tpvalor?on_conflict=evento_id,tp_valor", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(bases.slice(i, i + 1000)),
    });
  // Último fechamento vence: só desmarca o vigente da competência quando
  // entra um fechamento marcado vigente para ela.
  const compsVigentes = [...new Set(fechamentos.filter((f) => f.vigente).map((f) => f.competencia))];
  for (const loteComps of lotes(compsVigentes))
    await rest(`fechamentos_s5011?competencia=${filtroIn(loteComps)}&vigente=is.true`, {
      method: "PATCH", body: JSON.stringify({ vigente: false }),
    });
  if (fechamentos.length)
    await rest("fechamentos_s5011", { method: "POST", body: JSON.stringify(fechamentos) });
  // Exclusões/retificações: alvo deixa de ser vigente, chegue antes ou depois.
  const alvos = [...new Set(limpos.map((e) => e.evento.substitui_protocolo).filter(Boolean))];
  for (const loteAlvos of lotes(alvos))
    await rest(`eventos_esocial?protocolo=${filtroIn(loteAlvos)}&vigente=is.true`, {
      method: "PATCH", body: JSON.stringify({ vigente: false }),
    });
  const protocolos = limpos.map((e) => e.evento.protocolo);
  const excluidosAntes = new Set();
  for (const loteProtocolos of lotes(protocolos)) {
    const exclusoes = await rest(
      `eventos_esocial?select=substitui_protocolo&tipo_evento=eq.S-3000&substitui_protocolo=${filtroIn(loteProtocolos)}`);
    for (const ex of exclusoes || []) if (ex.substitui_protocolo) excluidosAntes.add(ex.substitui_protocolo);
  }
  for (const loteExcluidos of lotes([...excluidosAntes]))
    await rest(`eventos_esocial?protocolo=${filtroIn(loteExcluidos)}&vigente=is.true`, {
      method: "PATCH", body: JSON.stringify({ vigente: false }),
    });
  return { gravados: limpos.length, ignorados: eventosBrutos.length - limpos.length, itens: itens.length, itens_resolvidos_cadastro: itensResolvidosCadastro, bases: bases.length, fechamentos: fechamentos.length };
}

export async function importarHandler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erro: "POST" });
  if (!exigirSessao(req, res)) return;
  const origin = req.headers.origin, host = req.headers.host;
  if (origin && host) {
    try { if (new URL(origin).host !== host) return res.status(403).json({ erro: "origem não permitida" }); }
    catch { return res.status(403).json({ erro: "origem não permitida" }); }
  }
  const corpo = req.body || {};
  const rubricas = Array.isArray(corpo.rubricas) ? corpo.rubricas.slice(0, MAX_RUBRICAS) : [];
  const eventos = Array.isArray(corpo.eventos) ? corpo.eventos : [];
  if (eventos.length > MAX_EVENTOS) return res.status(413).json({ erro: `chunk grande demais: máximo ${MAX_EVENTOS} eventos por chamada` });
  try {
    let loteId = corpo.lote_id || null;
    if (!loteId) {
      const [lote] = await rest("lotes_importacao", {
        method: "POST", headers: { Prefer: "return=representation" },
        body: JSON.stringify({ qtd_arquivos: Math.max(0, parseInt(corpo.lote?.qtd_arquivos, 10) || 0) }),
      });
      loteId = lote.id;
    }
    const qtdRubricas = rubricas.length ? await gravarRubricas(rubricas) : 0;
    const resultado = eventos.length ? await gravarEventos(loteId, eventos) : { gravados: 0, ignorados: 0 };
    if (corpo.finalizar) {
      const alertas = (Array.isArray(corpo.alertas) ? corpo.alertas : []).slice(0, MAX_ALERTAS)
        .filter((a) => a?.tipo).map((a) => ({ lote_id: loteId, tipo: txt(a.tipo, 60), detalhe: txt(a.detalhe, 500) }));
      if (alertas.length) await rest("alertas_importacao", { method: "POST", body: JSON.stringify(alertas) });
      const r = corpo.resumo || {};
      await rest(`lotes_importacao?id=eq.${loteId}`, {
        method: "PATCH",
        body: JSON.stringify({
          concluido_em: new Date().toISOString(),
          status: alertas.length ? "com_alertas" : "concluido",
          qtd_novos: Math.max(0, parseInt(r.novos, 10) || 0),
          qtd_ignorados: Math.max(0, parseInt(r.ignorados, 10) || 0),
        }),
      });
      return res.status(200).json({ lote_id: loteId, rubricas: qtdRubricas, ...resultado, alertas: alertas.length, concluido: true });
    }
    return res.status(200).json({ lote_id: loteId, rubricas: qtdRubricas, ...resultado });
  } catch (e) {
    return res.status(502).json({ erro: e.message });
  }
}
