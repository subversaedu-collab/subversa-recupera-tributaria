// Importar XML: parser sintético + /api/importar com sessão e Supabase stub.
// Sem IMPORT_TOKEN no navegador, sem CPF completo, triagem manual preservada.
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://exemplo.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-de-teste-local";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-de-teste-local";
process.env.SESSION_SECRET = "segredo-de-teste-local";
delete process.env.IMPORT_TOKEN;

const { dividirEventosImportacao, montarCarga, parseXml, rubricasDoCadastro } = await import("../public/parser.js");

const env = (evt) => `<?xml version="1.0"?><eSocial xmlns="http://www.esocial.gov.br/schema/evt/teste">${evt}</eSocial>`;
const xmls = [
  env(`<evtTabRubrica Id="ID1"><ideRubrica><codRubr>9002</codRubr><ideTabRubr>1</ideTabRubr><iniValid>2024-01</iniValid></ideRubrica><dadosRubrica><dscRubr>Verba</dscRubr><natRubr>1000</natRubr><tpRubr>1</tpRubr><codIncCP>11</codIncCP></dadosRubrica></evtTabRubrica>`),
  env(`<evtRemun Id="ID2"><ideEvento><indRetif>1</indRetif><perApur>2026-06</perApur></ideEvento><ideTrabalhador><cpfTrab>12345678901</cpfTrab></ideTrabalhador><dmDev><infoPerApur><ideEstabLot><remunPerApur><itensRemun><codRubr>9002</codRubr><ideTabRubr>1</ideTabRubr><vrRubr>3500.00</vrRubr></itensRemun></remunPerApur></ideEstabLot></infoPerApur></dmDev></evtRemun>`),
  env(`<evtBasesTrab Id="ID3"><ideEvento><perApur>2026-06</perApur></ideEvento><ideTrabalhador><cpfTrab>12345678901</cpfTrab></ideTrabalhador><infoTrabalhador><infoPerApur><infoBaseCS><tpValor>11</tpValor><valor>3000.00</valor></infoBaseCS><infoBaseCS><tpValor>11</tpValor><valor>500.00</valor></infoBaseCS><infoBaseCS><tpValor>33</tpValor><valor>40.00</valor></infoBaseCS><infoBaseCS><tpValor>33</tpValor><valor>100.00</valor></infoBaseCS><detInfoPerRef><infoBaseCS><tpValor>11</tpValor><valor>9999.00</valor></infoBaseCS></detInfoPerRef></infoPerApur></infoTrabalhador></evtBasesTrab>`),
  env(`<evtCS Id="ID4"><ideEvento><perApur>2026-06</perApur></ideEvento><infoCS><infoContrib><infoCRContrib><tpCR>1138-01</tpCR><vrCR>720.00</vrCR></infoCRContrib><infoCRContrib><tpCR>1646-01</tpCR><vrCR>35.00</vrCR></infoCRContrib><infoCRContrib><tpCR>1082-01</tpCR><vrCR>385.00</vrCR></infoCRContrib></infoContrib><ideEstab><infoEstab><aliqRat>2.00</aliqRat><fap>0.5000</fap></infoEstab><ideLotacao><basesRemun><basesCp><vrSalFam>20.00</vrSalFam><vrSalMat>0.00</vrSalMat></basesCp></basesRemun></ideLotacao></ideEstab></infoCS></evtCS>`),
  env(`<evtRmnRPPS Id="ID5"><ideEvento><perApur>2026-06</perApur></ideEvento></evtRmnRPPS>`),
];
const cadastro = rubricasDoCadastro([{ ideTabRubr: "1", codRubr: "9002", iniValid: "2024-01", codIncCP: "11", "Triagem inicial": "PRIORITARIA" }]);
const carga = await montarCarga({ eventos: xmls.map(parseXml), rubricasCadastro: cadastro });
assert.equal(carga.rubricas.length, 1);
assert.equal(carga.eventos.length, 4, "S-1202 ignorado");
assert.equal(carga.resumo.ignorados, 1);
const mov = carga.eventos.find((e) => e.tipo_evento === "S-1200");
assert.match(mov.cpf_hash, /^[0-9a-f]{64}$/);
assert.equal(mov.cpf_mascarado, "***.456.***-**");
assert.ok(!JSON.stringify(carga).includes("12345678901"), "CPF completo não sai do parser");
assert.equal(mov.itens[0].cod_inc_cp, "11");
assert.equal(mov.itens[0].rubrica_cod, "9002");
const s5001 = carga.eventos.find((e) => e.tipo_evento === "S-5001");
assert.deepEqual(s5001.bases.map((b) => [b.tp_valor, b.valor, b.conhecido]), [[11, 3500, true], [33, 140, false]]);
assert.ok(carga.alertas.some((a) => a.tipo === "tpvalor_desconhecido" && a.detalhe.includes("33")));
const s5011 = carga.eventos.find((e) => e.tipo_evento === "S-5011");
assert.equal(s5011.fechamento.patronal_total, 700);
assert.equal(s5011.fechamento.base_patronal, 3500);
assert.equal(s5011.fechamento.darf, 1120);
assert.equal(s5011.fechamento.vigente, true);

// --- handler com Supabase stub ---
const chamadas = [];
globalThis.fetch = async (url, opcoes = {}) => {
  chamadas.push({ url, opcoes });
  const json = async (dados) => ({ ok: true, status: 200, text: async () => JSON.stringify(dados), json: async () => dados });
  if (url.includes("/auth/v1/token")) return json({ expires_in: 3600, user: { id: "user-123", email: "eduardo@exemplo.com" } });
  if (url.includes("rubricas_s1010?select=")) return json([
    { ide_tab_rubr: "1", cod_rubr: "9002", ini_valid: "2024-01", fim_valid: "9999-12", cod_inc_cp: "11", triagem_manual: true },
    { ide_tab_rubr: "1", cod_rubr: "9003", ini_valid: "2024-01", fim_valid: "9999-12", cod_inc_cp: "11", triagem_manual: false },
    { ide_tab_rubr: "1", cod_rubr: "9004", ini_valid: "2024-01", fim_valid: "9999-12", cod_inc_cp: "21", triagem_manual: false },
  ]);
  if (url.includes("lotes_importacao") && opcoes.method === "POST") return json([{ id: "lote-1" }]);
  if (url.includes("eventos_esocial?on_conflict")) {
    const corpo = JSON.parse(opcoes.body);
    return json(corpo.map((e, i) => ({ ...e, id: `ev-${i}` })));
  }
  if (url.includes("substitui_protocolo=in.")) return json([]);
  return json([]);
};
const { default: login } = await import("../api/login.js");
const { default: importar } = await import("../api/importar.js");
const mockRes = () => ({ statusCode: null, corpo: null, headers: {},
  status(c) { this.statusCode = c; return this; },
  json(d) { this.corpo = d; return this; },
  setHeader(n, v) { this.headers[n.toLowerCase()] = v; } });
const req = (extra = {}) => ({ method: "POST", headers: {}, query: {}, body: {}, ...extra });

let res = mockRes();
await importar(req({ body: { eventos: [] } }), res);
assert.equal(res.statusCode, 401, "importar sem sessão = 401");

res = mockRes();
await login(req({ body: { email: "eduardo@exemplo.com", senha: "x" } }), res);
const cookie = res.headers["set-cookie"].split(";")[0];

res = mockRes();
await importar(req({ headers: { cookie, origin: "https://outro.example", host: "site.example" }, body: { eventos: [] } }), res);
assert.equal(res.statusCode, 403, "origin estranha = 403");

res = mockRes();
await importar(req({ headers: { cookie }, body: { lote: { qtd_arquivos: 5 }, rubricas: carga.rubricas, eventos: [] } }), res);
assert.equal(res.statusCode, 200);
assert.equal(res.corpo.lote_id, "lote-1");
const upsertRub = chamadas.find((c) => c.url.includes("rubricas_s1010?on_conflict"));
assert.ok(upsertRub, "rubricas upsertadas");
assert.ok(!("triagem" in JSON.parse(upsertRub.opcoes.body)[0]), "triagem manual não é sobrescrita");

res = mockRes();
await importar(req({ headers: { cookie }, body: { lote_id: "lote-1", eventos: carga.eventos, finalizar: true, alertas: carga.alertas, resumo: carga.resumo } }), res);
assert.equal(res.statusCode, 200, "importar com sessão e sem token funciona");
assert.equal(res.corpo.gravados, 4);
assert.equal(res.corpo.concluido, true);
assert.ok(chamadas.some((c) => c.url.includes("itens_movimento") && c.opcoes.method === "POST"));
assert.ok(chamadas.some((c) => c.url.includes("fechamentos_s5011") && c.opcoes.method === "POST"));
assert.ok(!JSON.stringify(chamadas).includes("12345678901"), "CPF completo não vai ao Supabase");
const postBases = chamadas.filter((c) => c.url.includes("bases_s5001_tpvalor?on_conflict=evento_id,tp_valor") && c.opcoes.method === "POST");
assert.equal(postBases.length, 1, "bases gravadas com upsert por evento+tpValor");
assert.deepEqual(JSON.parse(postBases[0].opcoes.body).map((b) => [b.tp_valor, b.valor]), [[11, 3500], [33, 140]], "tpValor repetido somado numa linha só");

// Reimportação/lote parcial: mesmo evento repetido no chunk e bases
// duplicadas vindas de cliente antigo não duplicam nem quebram unique.
chamadas.length = 0;
const s5001Dup = { ...s5001, bases: [...s5001.bases, { ...s5001.bases[0], valor: 500 }, { ...s5001.bases[1], valor: 25 }] };
res = mockRes();
await importar(req({ headers: { cookie }, body: { lote_id: "lote-1", eventos: [s5001Dup, s5001Dup] } }), res);
assert.equal(res.statusCode, 200, "reimportar evento repetido não quebra");
assert.equal(res.corpo.gravados, 1, "protocolo repetido no chunk grava uma vez");
const postBasesDup = chamadas.filter((c) => c.url.includes("bases_s5001_tpvalor?on_conflict") && c.opcoes.method === "POST");
assert.deepEqual(JSON.parse(postBasesDup[0].opcoes.body).map((b) => [b.tp_valor, b.valor]), [[11, 4000], [33, 165]], "servidor soma tpValor repetido");

// Seed só no banco + reimportação só de XMLs: parser não conhece a rubrica
// 9003/9004F, manda cod_inc_cp nulo; servidor resolve pelo cadastro do
// Supabase (incl. férias-F) e a analítica não zera.
chamadas.length = 0;
const movSemCadastro = {
  tipo_evento: "S-1200", protocolo: "ID-SEM-CADASTRO", competencia: "2026-06",
  cpf_hash: mov.cpf_hash, cpf_mascarado: mov.cpf_mascarado, vigente: true,
  itens: [
    { competencia: "2026-06", cpf_hash: mov.cpf_hash, cpf_mascarado: mov.cpf_mascarado,
      ide_tab_rubr: "1", cod_rubr: "9003", ini_valid_rubr: null,
      rubrica_ide_tab: null, rubrica_cod: null, rubrica_ini_valid: null,
      cod_inc_cp: null, valor_verba: 1000, valor_tributado: 1000 },
    { competencia: "2026-06", cpf_hash: mov.cpf_hash, cpf_mascarado: mov.cpf_mascarado,
      ide_tab_rubr: "1", cod_rubr: "9004F", ini_valid_rubr: null,
      rubrica_ide_tab: null, rubrica_cod: null, rubrica_ini_valid: null,
      cod_inc_cp: null, valor_verba: 500, valor_tributado: 500 },
  ],
  bases: [], fechamento: null,
};
res = mockRes();
await importar(req({ headers: { cookie }, body: { lote_id: "lote-1", eventos: [movSemCadastro] } }), res);
assert.equal(res.statusCode, 200, "importar só XML com cadastro no banco funciona");
assert.equal(res.corpo.itens_resolvidos_cadastro, 2, "servidor resolveu os 2 itens pelo cadastro");
const postItens = chamadas.find((c) => c.url.includes("itens_movimento") && c.opcoes.method === "POST");
const itensGravados = JSON.parse(postItens.opcoes.body);
assert.deepEqual(itensGravados.map((i) => [i.cod_rubr, i.cod_inc_cp, i.rubrica_cod]),
  [["9003", "11", "9003"], ["9004F", "21", "9004"]],
  "cod_inc_cp e rubrica resolvida gravados (férias-F inclusive)");

// Chunk adaptativo: limita eventos/filhos/payload para o Worker.
const muitos = Array.from({ length: 250 }, (_, i) => ({ protocolo: `P${i}`, itens: Array(30).fill({ valor: 1 }), bases: [] }));
const chunks = dividirEventosImportacao(muitos);
assert.ok(chunks.length >= 4 && chunks.every((c) => c.length <= 100), "chunks adaptativos por filhos/eventos");
assert.equal(chunks.flat().length, 250);

// Pior caso de subrequests: 200 exclusões S-3000 no chunk. Antes era um
// PATCH por alvo (+ um por exclusão prévia) e estourava o Worker; agora
// filtros in.() em lotes de 50 mantêm a invocação bem abaixo do limite.
chamadas.length = 0;
const exclusoes200 = Array.from({ length: 200 }, (_, i) => ({
  tipo_evento: "S-3000", protocolo: `EXC-${i}`, competencia: "2026-06",
  cpf_hash: null, cpf_mascarado: null, vigente: true,
  substitui_protocolo: `ALVO-${i}`, itens: [], bases: [], fechamento: null,
}));
res = mockRes();
await importar(req({ headers: { cookie }, body: { lote_id: "lote-1", eventos: exclusoes200 } }), res);
assert.equal(res.statusCode, 200, "chunk de 200 exclusões importa");
assert.equal(res.corpo.gravados, 200);
assert.ok(chamadas.length < 30, `subrequests por invocação sob controle: ${chamadas.length}`);
const patchesAlvo = chamadas.filter((c) => c.url.includes("eventos_esocial?protocolo=in.") && c.opcoes.method === "PATCH");
assert.equal(patchesAlvo.length, 4, "alvos de exclusão em 4 PATCH bulk, não 200");

console.log("importar: parser, tpValor repetido somado, reimportação segura, sessão sem token, bulk upsert, subrequests sob controle, triagem manual e resolução pelo cadastro do banco OK");
