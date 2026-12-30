// Parser eSocial da etapa 1 — roda no navegador (XML bruto nunca sai da
// máquina) e também em Node, para o teste de aceite com a massa real.
// Regras reaproveitadas do exercício local / Excel:
//   movimento só S-1200/S-2299/S-2399 (S-1202/S-1207 ignorados com alerta);
//   S-5001 por infoBaseCS/tpValor fora de detInfoPerRef/infoPerAnt;
//   S-5011 último fechamento vence, patronal 1138 - vrSalFam - vrSalMat,
//   RAT 1646, terceiros da lista do Excel, segurados 1082+1099,
//   base patronal = RAT / (Aliq_RAT x FAP), FAP padrão 0,5;
//   rubrica vigente/sem-data/só-código/férias-F; CPF só hash + máscara.

export const EVT_TIPO = {
  evtInfoEmpregador: "S-1000", evtTabEstab: "S-1005", evtTabRubrica: "S-1010",
  evtTabLotacao: "S-1020", evtTabCargo: "S-1030", evtTabFuncao: "S-1040",
  evtRemun: "S-1200", evtRmnRPPS: "S-1202", evtBenPrRP: "S-1207",
  evtPgtos: "S-1210", evtFechaEvPer: "S-1299", evtDeslig: "S-2299",
  evtTSVInicio: "S-2300", evtTSVTermino: "S-2399", evtExclusao: "S-3000",
  evtBasesTrab: "S-5001", evtIrrfBenef: "S-5002", evtBasesFGTS: "S-5003",
  evtCS: "S-5011", evtIrrf: "S-5012",
};
export const MOVIMENTO = new Set(["S-1200", "S-2299", "S-2399"]);
export const UTEIS = new Set([...MOVIMENTO, "S-1010", "S-5001", "S-5011", "S-3000"]);
export const COD_ANALITICA = new Set(["11", "12", "13", "14", "21", "22"]);
const TP_CONHECIDO = new Set(["11", "12", "13", "14", "21", "22", "23", "24"]);
const CR_TERCEIROS = ["1170", "1176", "1181", "1184", "1191", "1196", "1200", "1205", "1209", "1213", "1218", "1221"];

export const r2 = (n) => Math.round((+n || 0) * 100) / 100;
export function num(s) {
  if (typeof s === "number") return Number.isNaN(s) ? 0 : s;
  let t = String(s ?? "").trim();
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = parseFloat(t);
  return Number.isNaN(n) ? 0 : n;
}
export function normComp(v) {
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/) || s.match(/^(\d{4})(\d{2})$/);
  if (m) return +m[2] >= 1 && +m[2] <= 13 ? `${m[1]}-${String(m[2]).padStart(2, "0")}` : "";
  m = s.match(/^(?:\d{1,2}[-/])?(\d{1,2})[-/](\d{4})$/);
  if (m) return +m[1] >= 1 && +m[1] <= 12 ? `${m[2]}-${String(m[1]).padStart(2, "0")}` : "";
  return "";
}
export function normCodInc(v) {
  const s = String(v ?? "").trim().replace(/\.0+$/, "");
  return /^\d{1,2}$/.test(s) ? s.padStart(2, "0") : s;
}
export function normIdeCod(ideCod) {
  const s = String(ideCod ?? ""), i = s.indexOf("|");
  if (i < 0) return s.trim().replace(/,/g, ".").replace(/\s+/g, " ");
  let ide = s.slice(0, i).trim();
  const cod = s.slice(i + 1).trim().replace(/,/g, ".").replace(/\s+/g, " ");
  if (/^\d+$/.test(ide)) ide = String(parseInt(ide, 10));
  return `${ide}|${cod}`;
}
export function mascaraCpf(cpf) {
  const d = String(cpf ?? "").replace(/\D/g, "");
  return d.length >= 6 ? `***.${d.slice(3, 6)}.***-**` : "***.***.***-**";
}
export async function hashCpf(cpf) {
  const d = String(cpf ?? "").replace(/\D/g, "");
  if (!d) return null;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(d));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// --- leitura XML por tags (sem DOM, igual no navegador e em Node) ---
const decodifica = (s) => String(s ?? "")
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
function textos(xml, tag) {
  const re = new RegExp(`<(?:[\\w.-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`, "g");
  return [...xml.matchAll(re)].map((m) => decodifica(m[1].replace(/<[^>]+>/g, "")));
}
const primeiro = (xml, tag) => textos(xml, tag)[0] ?? "";
function blocos(xml, tag) {
  const re = new RegExp(`<(?:[\\w.-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`, "g");
  return [...xml.matchAll(re)].map((m) => m[1]);
}
function somaTag(xml, tag) { return r2(textos(xml, tag).reduce((a, v) => a + num(v), 0)); }
// Um S-5001 pode repetir o mesmo tpValor (ex.: vários infoBaseCS do mesmo
// período). A tabela é única por evento+tpValor: soma antes de enviar.
export function agregarBases(bases) {
  const mapa = new Map();
  for (const b of bases || []) {
    const tp = parseInt(b?.tp_valor, 10);
    if (!Number.isInteger(tp)) continue;
    const antiga = mapa.get(tp);
    if (antiga) {
      antiga.valor = r2(antiga.valor + num(b.valor));
      antiga.conhecido = antiga.conhecido && b.conhecido !== false;
    } else mapa.set(tp, { ...b, tp_valor: tp, valor: r2(num(b.valor)), conhecido: b.conhecido !== false });
  }
  return [...mapa.values()].sort((a, b) => a.tp_valor - b.tp_valor);
}

export function calcular5011(cr, deducoes) {
  if (!cr || !Object.keys(cr).length) return null;
  const v = (cod) => (cr[cod] == null ? null : cr[cod]);
  let terceiros = 0, temTerc = false;
  for (const cod of CR_TERCEIROS) if (cr[cod] != null) { terceiros = r2(terceiros + cr[cod]); temTerc = true; }
  const patronalBruto = v("1138");
  return {
    patronalBruto,
    patronal: patronalBruto == null ? null : r2(patronalBruto - (deducoes || 0)),
    rat: v("1646") != null ? v("1646") : v("1141"),
    terceiros: temTerc ? terceiros : 0,
    segurados: cr["1082"] == null && cr["1099"] == null ? null : r2((cr["1082"] || 0) + (cr["1099"] || 0)),
  };
}
export function basePatronal5011(patronal, rat, aliqRat, fap) {
  if (rat != null && rat > 0 && aliqRat != null && fap != null && aliqRat * fap > 0)
    return r2(rat / ((aliqRat / 100) * fap));
  if (patronal != null) return r2(patronal / 0.2);
  return null;
}

// Um XML -> evento processado (sem CPF completo no resultado final:
// cpf fica só em memória até o hash, em montarCarga).
export function parseXml(texto) {
  const xml = String(texto ?? "");
  const mEvt = xml.match(/<(?:[\w.-]+:)?(evt[A-Za-z]+)\s[^>]*\bId="([^"]*)"/)
    || xml.match(/<(?:[\w.-]+:)?(evt[A-Za-z]+)[\s>]/);
  if (!mEvt) return null;
  const evtName = mEvt[1];
  const tipo = EVT_TIPO[evtName] || evtName;
  const id = mEvt[2] || "";
  // recibo próprio: dentro de retornoEvento/recibo, não o nrRecibo de ideEvento
  let recibo = "";
  for (const bloco of blocos(xml, "retornoEvento")) recibo = primeiro(bloco, "nrRecibo") || recibo;
  const indRetif = primeiro(xml, "indRetif");
  const reciboOrig = indRetif === "2" ? primeiro(xml, "nrRecibo") : "";
  const compRaw = primeiro(xml, "perApur") || primeiro(xml, "perRef")
    || primeiro(xml, "dtDeslig").slice(0, 7) || primeiro(xml, "dtTerm").slice(0, 7);
  const comp = normComp(compRaw);
  const cpf = primeiro(xml, "cpfTrab") || primeiro(xml, "cpfBenef");
  const out = { tipo, id, recibo, reciboOrig, comp, cpf, payload: null, alvoExclusao: "", rubrica: null, dh: primeiro(xml, "dhProcessamento") };

  if (tipo === "S-1010") {
    const cod = primeiro(xml, "codRubr"), ide = primeiro(xml, "ideTabRubr"), ini = normComp(primeiro(xml, "iniValid"));
    const chave = `${normIdeCod(`${ide}|${cod}`)}|${ini}`;
    out.payload = chave;
    if (/<(?:[\w.-]+:)?exclusao[\s>]/.test(xml)) out.rubrica = { chave, excluir: true };
    else out.rubrica = {
      chave, ide_tab_rubr: normIdeCod(`${ide}|${cod}`).split("|")[0],
      cod_rubr: normIdeCod(`${ide}|${cod}`).split("|").slice(1).join("|"), ini_valid: ini,
      descricao: primeiro(xml, "dscRubr") || null, nat_rubr: primeiro(xml, "natRubr") || null,
      tp_rubr: primeiro(xml, "tpRubr") || null, cod_inc_cp: normCodInc(primeiro(xml, "codIncCP")) || null,
      fim_valid: normComp(primeiro(xml, "fimValid")) || null, triagem: null,
    };
  } else if (MOVIMENTO.has(tipo) || tipo === "S-1202" || tipo === "S-1207") {
    const agg = {};
    for (const it of blocos(xml, "itensRemun")) {
      const k = normIdeCod(`${primeiro(it, "ideTabRubr")}|${primeiro(it, "codRubr")}`);
      agg[k] = r2((agg[k] || 0) + num(primeiro(it, "vrRubr")));
    }
    out.payload = Object.entries(agg);
  } else if (tipo === "S-5001") {
    // infoBaseCS do período, fora de detInfoPerRef/infoPerAnt
    const semRef = xml.replace(/<(?:[\w.-]+:)?(detInfoPerRef|infoPerAnt)(?:\s[^>]*)?>[\s\S]*?<\/\1>/g, "");
    const bases = [];
    for (const el of blocos(semRef, "infoBaseCS")) {
      const tp = primeiro(el, "tpValor");
      if (tp) bases.push({ tp_valor: parseInt(tp, 10), valor: r2(num(primeiro(el, "valor"))), conhecido: TP_CONHECIDO.has(tp.padStart(2, "0")) });
    }
    out.payload = agregarBases(bases);
    out.protocoloBase = primeiro(xml, "nrRecArqBase");
  } else if (tipo === "S-5011") {
    const cr = {};
    for (const g of blocos(xml, "infoCRContrib")) {
      const tp = primeiro(g, "tpCR").replace(/\D/g, "").slice(0, 4);
      if (tp) cr[tp] = r2((cr[tp] || 0) + num(primeiro(g, "vrCR")));
    }
    const vrSalFam = somaTag(xml, "vrSalFam"), vrSalMat = somaTag(xml, "vrSalMat");
    const vrSalPat = somaTag(xml, "vrSalPat");
    const calc = calcular5011(cr, vrSalFam + vrSalMat);
    const aliqRatTxt = primeiro(xml, "aliqRat"), fapTxt = primeiro(xml, "fap");
    const aliqRat = aliqRatTxt === "" ? null : num(aliqRatTxt);
    const fap = fapTxt === "" ? 0.5 : num(fapTxt); // padrão do Excel sem FAP no XML
    const patronal = calc ? calc.patronal : null;
    const rat = calc ? calc.rat : null;
    const terceiros = calc ? calc.terceiros : null;
    const segurados = calc ? calc.segurados : null;
    out.payload = {
      competencia: comp,
      base_patronal: basePatronal5011(patronal, rat, aliqRat, fap),
      patronal_total: patronal, rat_ajustado: rat, terceiros,
      vr_sal_fam: vrSalFam, vr_sal_mat: vrSalMat, vr_sal_pat: vrSalPat || null,
      segurados_1082_1099: segurados, aliq_rat: aliqRat, fap,
      darf: calc ? r2((patronal || 0) + (rat || 0) + (terceiros || 0) + (segurados || 0)) : null,
    };
  } else if (tipo === "S-3000") {
    out.alvoExclusao = primeiro(xml, "nrRecEvt");
  }
  return out;
}

// --- Cadastro S-1010 do Excel (JSON/CSV) ---
const CAD_MAP = { ide: "ide", cod: "cod", ini: "ini", fim: "fim", fimef: "fimef", desc: "desc", nat: "nat", tp: "tp", codinc: "codinc", natureza: "natureza", triagem: "triagem", idetabr: "ide", idetabrur: "ide", idetabrubr: "ide", codrubr: "cod", inivalid: "ini", fimvalidoriginal: "fim", fimefetivoprovisorio: "fimef", descricaomunicipal: "desc", descricao: "desc", natrubr: "nat", tprubr: "tp", codinccp: "codinc", naturezaoficialreferencia: "natureza", triageminicial: "triagem" };
const chaveNorm = (h) => String(h || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
export function parseCsvCadastro(texto) {
  const src = String(texto).replace(/^﻿/, "");
  const linhas = []; let linha = [], campo = "", aspas = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (aspas) { if (c === '"') { if (src[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c; }
    else if (c === '"') aspas = true;
    else if (c === ";") { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i++; linha.push(campo); campo = ""; if (linha.length > 1 || linha[0]) linhas.push(linha); linha = []; }
    else campo += c;
  }
  linha.push(campo); if (linha.length > 1 || linha[0]) linhas.push(linha);
  if (!linhas.length) return [];
  const heads = linhas[0].map((h) => CAD_MAP[chaveNorm(h)] || "");
  return linhas.slice(1).map((l) => { const o = {}; heads.forEach((h, i) => { if (h) o[h] = String(l[i] ?? "").trim(); }); return o; });
}
export function rubricasDoCadastro(rows) {
  const out = [];
  for (const row of rows || []) {
    const o = {};
    for (const [k, v] of Object.entries(row)) { const d = CAD_MAP[chaveNorm(k)]; if (d) o[d] = String(v ?? "").trim(); }
    if (!o.ide || !o.cod || !o.ini) continue;
    const ideCod = normIdeCod(`${o.ide}|${o.cod}`);
    const triagem = (o.triagem || "").toUpperCase();
    out.push({
      ide_tab_rubr: ideCod.split("|")[0], cod_rubr: ideCod.split("|").slice(1).join("|"),
      ini_valid: normComp(o.ini), fim_valid: normComp(o.fim) || normComp(o.fimef) || null,
      descricao: o.desc || o.natureza || null, nat_rubr: o.nat || null, tp_rubr: o.tp || null,
      cod_inc_cp: normCodInc(o.codinc) || null,
      triagem: ["PRIORITARIA", "CONDICIONAL", "EXCLUIR", "REVISAR"].includes(triagem) ? triagem : null,
    });
  }
  return out;
}

// --- resolução de rubrica (vigente/sem-data/só-código/férias-F) ---
export function indiceRubricas(rubricas) {
  const idx = {}, porCod = {};
  for (const r of rubricas) {
    const chave = normIdeCod(`${r.ide_tab_rubr}|${r.cod_rubr}`);
    (idx[chave] ||= []).push(r);
    (porCod[chave.split("|").slice(1).join("|")] ||= []).push(r);
  }
  for (const lista of [...Object.values(idx), ...Object.values(porCod)])
    lista.sort((a, b) => (a.ini_valid < b.ini_valid ? -1 : 1));
  return { idx, porCod };
}
function versaoVigente(versoes, comp) {
  if (!versoes?.length) return null;
  const ok = versoes.filter((v) => (!comp || !v.ini_valid || v.ini_valid <= comp) && (!comp || !v.fim_valid || comp <= v.fim_valid));
  return ok.length ? ok[ok.length - 1] : null;
}
function versaoMaisProxima(versoes, comp) {
  if (!versoes?.length) return null;
  const ate = versoes.filter((v) => !comp || !v.ini_valid || v.ini_valid <= comp);
  return ate.length ? ate[ate.length - 1] : versoes[0];
}
export function buscarRubrica({ idx, porCod }, ideCod, comp) {
  const chave = normIdeCod(ideCod);
  const vigente = versaoVigente(idx[chave], comp);
  if (vigente && normCodInc(vigente.cod_inc_cp)) return { rub: vigente, via: "vigente" };
  const semData = versaoMaisProxima(idx[chave], comp);
  if (semData && normCodInc(semData.cod_inc_cp)) return { rub: semData, via: "sem-data" };
  const cod = chave.split("|").slice(1).join("|");
  const soCodigo = versaoVigente(porCod[cod], comp) || versaoMaisProxima(porCod[cod], comp);
  if (soCodigo && normCodInc(soCodigo.cod_inc_cp)) return { rub: soCodigo, via: "so-codigo" };
  if (/F$/.test(cod) && cod.length > 1) {
    const base = `${chave.split("|")[0]}|${cod.slice(0, -1)}`;
    const rubBase = versaoVigente(idx[base], comp) || versaoMaisProxima(idx[base], comp);
    if (rubBase && normCodInc(rubBase.cod_inc_cp)) return { rub: rubBase, via: "ferias-f" };
  }
  const qualquer = vigente || semData || soCodigo;
  return qualquer ? { rub: qualquer, via: "sem-codinc" } : null;
}

// Estado processado do exercício local (estado-apurador-*.json) -> mesmos
// eventos/rubricas do parser, sem reabrir XML. CPF já vem h:<hash>:<máscara>.
export function eventosDoEstado(estado) {
  const rubricas = Object.entries(estado.rubricas || {}).map(([chave, r]) => {
    const partes = chave.split("|"), ini = normComp(partes[partes.length - 1]);
    const ideCod = normIdeCod(partes.slice(0, -1).join("|"));
    const triagem = String(r[8] || "").toUpperCase();
    return {
      ide_tab_rubr: ideCod.split("|")[0], cod_rubr: ideCod.split("|").slice(1).join("|"),
      ini_valid: ini, fim_valid: normComp(r[6]) || normComp(r[5]) || null,
      descricao: r[0] || r[7] || null, nat_rubr: r[1] || null, tp_rubr: r[2] || null,
      cod_inc_cp: normCodInc(r[3]) || null,
      triagem: ["PRIORITARIA", "CONDICIONAL", "EXCLUIR", "REVISAR"].includes(triagem) ? triagem : null,
    };
  }).filter((r) => r.ini_valid);
  const eventos = [];
  for (const [chave, e] of Object.entries(estado.eventos || {})) {
    if (!Array.isArray(e)) continue;
    const [tipo, comp, cpf, vigente, recibo, ordem, payload] = e;
    const ev = { tipo, id: chave, recibo: recibo || "", reciboOrig: "", comp: normComp(comp) || comp, cpf: cpf || "", vigente: vigente !== 0 && vigente !== "0" && vigente !== false, ordem: ordem || 0, payload: null, alvoExclusao: "", rubrica: null, dh: "" };
    if (MOVIMENTO.has(tipo) && Array.isArray(payload)) ev.payload = payload.map(([k, v]) => [normIdeCod(k), r2(num(v))]);
    else if (tipo === "S-5001" && Array.isArray(payload)) {
      ev.payload = [];
      if (payload[0]) ev.payload.push({ tp_valor: 11, valor: r2(payload[0]), conhecido: true });
      if (payload[1]) ev.payload.push({ tp_valor: 21, valor: r2(payload[1]), conhecido: true });
      for (const [tp, valor] of Object.entries(payload[2] || {}))
        ev.payload.push({ tp_valor: parseInt(tp, 10), valor: r2(valor), conhecido: false });
      ev.payload = agregarBases(ev.payload);
    } else if (tipo === "S-5011" && Array.isArray(payload)) {
      const aliqRat = payload[9] ?? null, fap = payload[10] ?? 0.5;
      ev.dh = payload[3] || "";
      ev.payload = {
        competencia: ev.comp, base_patronal: basePatronal5011(payload[4] ?? null, payload[5] ?? null, aliqRat, fap),
        patronal_total: payload[4] ?? null, rat_ajustado: payload[5] ?? null, terceiros: payload[6] ?? null,
        vr_sal_fam: null, vr_sal_mat: null, vr_sal_pat: null,
        segurados_1082_1099: payload[7] ?? null, aliq_rat: aliqRat, fap, darf: payload[8] ?? null,
      };
    } else if (tipo === "S-1010") ev.payload = payload;
    eventos.push(ev);
  }
  return { rubricas, eventos, ignorados: estado.ignorados || {} };
}

// Monta a carga agregada pronta para /api/importar: rubricas mescladas,
// eventos com itens/bases/fechamento, alertas agregados e resumo.
// Nenhum CPF completo sai daqui: só cpf_hash + cpf_mascarado.
export async function montarCarga({ eventos, rubricasCadastro = [], ignorados = {} }) {
  const mapaRub = new Map();
  const poeRub = (r, sobrescreveTriagem) => {
    if (!r?.ini_valid) return;
    const chave = `${normIdeCod(`${r.ide_tab_rubr}|${r.cod_rubr}`)}|${r.ini_valid}`;
    const antiga = mapaRub.get(chave);
    if (!antiga) { mapaRub.set(chave, { ...r }); return; }
    for (const campo of ["descricao", "nat_rubr", "tp_rubr", "cod_inc_cp", "fim_valid"])
      if (r[campo]) antiga[campo] = r[campo];
    if (sobrescreveTriagem && r.triagem) antiga.triagem = r.triagem;
    else if (!antiga.triagem && r.triagem) antiga.triagem = r.triagem;
  };
  for (const r of rubricasCadastro) poeRub(r, true);
  const uteis = [], resumo = { arquivos: eventos.length, novos: 0, ignorados: 0, porTipo: {}, semProtocolo: 0 };
  const alertasTp = {}, semCadastro = {};
  for (const [tipo, qtd] of Object.entries(ignorados)) { resumo.ignorados += qtd; resumo.porTipo[tipo] = (resumo.porTipo[tipo] || 0) + qtd; }
  for (const p of eventos) {
    if (!UTEIS.has(p.tipo)) {
      resumo.ignorados++; resumo.porTipo[p.tipo] = (resumo.porTipo[p.tipo] || 0) + 1;
      continue;
    }
    if (p.rubrica && !p.rubrica.excluir) poeRub(p.rubrica, false);
    uteis.push(p);
  }
  const rubricas = [...mapaRub.values()];
  const indice = indiceRubricas(rubricas);

  // último fechamento vence por competência (dhProcessamento, depois ordem)
  const fechPorComp = {};
  uteis.filter((p) => p.tipo === "S-5011" && p.vigente !== false)
    .forEach((p, i) => { (fechPorComp[p.comp] ||= []).push({ p, i }); });
  const fechVigente = new Set();
  for (const lista of Object.values(fechPorComp)) {
    lista.sort((a, b) => (a.p.dh || "") < (b.p.dh || "") ? -1 : (a.p.dh || "") > (b.p.dh || "") ? 1 : (a.p.ordem || a.i) - (b.p.ordem || b.i));
    fechVigente.add(lista[lista.length - 1].p);
  }

  const excluidos = new Set(), retificados = new Set();
  for (const p of uteis) {
    if (p.tipo === "S-3000" && p.alvoExclusao) excluidos.add(p.alvoExclusao);
    if (p.reciboOrig) retificados.add(p.reciboOrig);
  }

  const saida = [];
  for (const p of uteis) {
    const protocolo = p.recibo || p.id || p.protocoloBase || "";
    if (!protocolo) { resumo.semProtocolo++; continue; }
    resumo.porTipo[p.tipo] = (resumo.porTipo[p.tipo] || 0) + 1;
    let cpfHash = null, cpfMasc = null;
    if (typeof p.cpf === "string" && p.cpf.startsWith("h:")) {
      const [, hash, masc] = p.cpf.split(":");
      cpfHash = hash || null; cpfMasc = masc || "***.***.***-**";
    } else if (p.cpf) { cpfHash = await hashCpf(p.cpf); cpfMasc = mascaraCpf(p.cpf); }
    const vigente = p.vigente !== false && !excluidos.has(protocolo) && !excluidos.has(p.id)
      && !retificados.has(protocolo) && !retificados.has(p.id);
    const ev = {
      tipo_evento: p.tipo, protocolo, competencia: p.comp || null,
      cpf_hash: cpfHash, cpf_mascarado: cpfMasc, vigente,
      substitui_protocolo: p.tipo === "S-3000" ? (p.alvoExclusao || null) : (p.reciboOrig || null),
      itens: [], bases: [], fechamento: null,
    };
    if (MOVIMENTO.has(p.tipo) && Array.isArray(p.payload)) {
      for (const [ideCod, valor] of p.payload) {
        const achado = buscarRubrica(indice, ideCod, p.comp);
        const codInc = achado ? normCodInc(achado.rub.cod_inc_cp) || null : null;
        if (!achado) semCadastro[ideCod] = (semCadastro[ideCod] || 0) + 1;
        ev.itens.push({
          competencia: p.comp, cpf_hash: cpfHash, cpf_mascarado: cpfMasc,
          ide_tab_rubr: ideCod.split("|")[0], cod_rubr: ideCod.split("|").slice(1).join("|"),
          ini_valid_rubr: achado?.rub.ini_valid || null,
          rubrica_ide_tab: achado?.rub.ide_tab_rubr || null,
          rubrica_cod: achado?.rub.cod_rubr || null,
          rubrica_ini_valid: achado?.rub.ini_valid || null,
          cod_inc_cp: codInc, valor_verba: r2(valor), valor_tributado: r2(valor),
        });
      }
    } else if (p.tipo === "S-5001" && Array.isArray(p.payload)) {
      ev.bases = agregarBases(p.payload).map((b) => ({ competencia: p.comp, cpf_hash: cpfHash, tp_valor: b.tp_valor, valor: r2(b.valor), conhecido: b.conhecido !== false }));
      for (const b of ev.bases) if (!b.conhecido) alertasTp[b.tp_valor] = (alertasTp[b.tp_valor] || 0) + 1;
    } else if (p.tipo === "S-5011" && p.payload) {
      ev.fechamento = { ...p.payload, vigente: vigente && fechVigente.has(p) };
      if (ev.fechamento.vr_sal_pat) alertasTp["vrSalPat"] = (alertasTp["vrSalPat"] || 0) + 1;
    }
    saida.push(ev);
  }
  resumo.novos = saida.length;
  const alertas = [
    ...Object.entries(alertasTp).map(([tp, qtd]) => ({ tipo: "tpvalor_desconhecido", detalhe: `tpValor ${tp}: ${qtd} ocorrência(s) no S-5001 fora de 11-14/21-24; não entrou em soma conhecida — decidir a regra (ex.: 33 salário-paternidade 2027).` })),
    ...Object.entries(semCadastro).map(([codigo, qtd]) => ({ tipo: "rubrica_sem_cadastro", detalhe: `${codigo}: ${qtd} item(ns) sem rubrica no Cadastro_S1010; fora da analítica até cadastrar.` })),
    ...Object.entries(resumo.porTipo).filter(([t]) => !UTEIS.has(t)).map(([t, qtd]) => ({ tipo: "tipo_ignorado", detalhe: `${t}: ${qtd} arquivo(s) ignorado(s), como no Excel.` })),
  ];
  return { rubricas, eventos: saida, alertas, resumo };
}

// Chunks adaptativos para o limite de subrequests do Cloudflare Worker:
// poucos eventos, poucos filhos e payload limitado. Um evento gigante vai
// sozinho; se ainda assim falhar, o front divide o chunk e retoma com
// segurança (upsert por protocolo).
export function dividirEventosImportacao(eventos, { maxEventos = 100, maxFilhos = 2000, maxBytes = 750000 } = {}) {
  const chunks = [];
  let atual = [], filhos = 0, bytes = 2;
  for (const ev of eventos || []) {
    const qtdFilhos = (ev.itens?.length || 0) + (ev.bases?.length || 0) + (ev.fechamento ? 1 : 0);
    const tamanho = JSON.stringify(ev).length + 1;
    if (atual.length && (atual.length >= maxEventos || filhos + qtdFilhos > maxFilhos || bytes + tamanho > maxBytes)) {
      chunks.push(atual); atual = []; filhos = 0; bytes = 2;
    }
    atual.push(ev); filhos += qtdFilhos; bytes += tamanho;
  }
  if (atual.length) chunks.push(atual);
  return chunks;
}
