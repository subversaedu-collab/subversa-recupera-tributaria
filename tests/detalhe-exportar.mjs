// Popup analítico + exportação: composição agregada sem CPF completo/hash,
// CSV pt-BR e XLSX OOXML válido (zip store) gerados sem biblioteca.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

process.env.SUPABASE_URL = "https://exemplo.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-de-teste-local";
process.env.SESSION_SECRET = "segredo-de-teste-local-detalhe";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-de-teste-local";

const chamadas = [];
globalThis.fetch = async (url) => {
  chamadas.push(url);
  const responder = (dados) => ({ ok: true, status: 200, text: async () => JSON.stringify(dados), json: async () => dados });
  if (url.includes("itens_movimento")) return responder([
    { ide_tab_rubr: "1", cod_rubr: "1000", rubrica_ide_tab: "1", rubrica_cod: "1000", rubrica_ini_valid: "2024-01", cod_inc_cp: "11", valor_verba: 100.10, valor_tributado: 100.10 },
    { ide_tab_rubr: "1", cod_rubr: "1000", rubrica_ide_tab: "1", rubrica_cod: "1000", rubrica_ini_valid: "2024-01", cod_inc_cp: "11", valor_verba: 50.20, valor_tributado: 50.20 },
    { ide_tab_rubr: "1", cod_rubr: "2000", rubrica_ide_tab: "1", rubrica_cod: "2000", rubrica_ini_valid: "2024-01", cod_inc_cp: "21", valor_verba: 30, valor_tributado: 30 },
    { ide_tab_rubr: "1", cod_rubr: "3000", rubrica_ide_tab: "1", rubrica_cod: "3000", rubrica_ini_valid: "2024-01", cod_inc_cp: "31", valor_verba: 10, valor_tributado: 10 },
    { ide_tab_rubr: "2", cod_rubr: "0001", rubrica_ide_tab: "2", rubrica_cod: "0001", rubrica_ini_valid: "2024-01", cod_inc_cp: "00", valor_verba: 5, valor_tributado: 5 },
  ]);
  if (url.includes("bases_s5001_tpvalor")) return responder([
    { tp_valor: 11, valor: 150.30 }, { tp_valor: 21, valor: 16.53 },
  ]);
  if (url.includes("rubricas_s1010")) return responder([
    { ide_tab_rubr: "1", cod_rubr: "1000", ini_valid: "2024-01", descricao: "Salário base" },
    { ide_tab_rubr: "1", cod_rubr: "2000", ini_valid: "2024-01", descricao: "Salário-maternidade" },
    { ide_tab_rubr: "1", cod_rubr: "3000", ini_valid: "2024-01", descricao: "INSS Terceiros" },
    { ide_tab_rubr: "2", cod_rubr: "0001", ini_valid: "2024-01", descricao: "Bolsa Auxílio" },
  ]);
  return responder([]);
};

const { moduloHandler } = await import("../lib/modulo.js");
const { criarTokenSessao, COOKIE_SESSAO } = await import("../lib/auth.js");
const cookie = `${COOKIE_SESSAO}=${encodeURIComponent(criarTokenSessao({ id: "edu-1", email: "eduardo@exemplo.com" }).token)}`;
const mockRes = () => ({ statusCode: null, corpo: null,
  status(c) { this.statusCode = c; return this; }, json(d) { this.corpo = d; return this; }, setHeader() {} });

// Sem sessão não abre composição.
let res = mockRes();
await moduloHandler({ method: "GET", headers: {}, query: { nome: "detalhe", origem: "conf5001", competencia: "2026-06", cpf: "***.123.456-**" } }, res);
assert.equal(res.statusCode, 401);

res = mockRes();
await moduloHandler({ method: "GET", headers: { cookie },
  query: { nome: "detalhe", origem: "conf5001", competencia: "2026-06", cpf: "***.123.456-**" } }, res);
assert.equal(res.statusCode, 200);
const d = res.corpo.detalhe;
assert.equal(d.itens.length, 4);
assert.equal(d.itens[0].descricao, "Salário base");
assert.equal(d.itens[0].itens, 2);
assert.equal(d.totais.valor_verba, 195.30);
// Mesma regra do tpValor nos itens: 11–14/21/22 entram na base analítica;
// 00/31 são informativos (vermelho) e ficam fora do total da seção.
assert.deepEqual(Object.fromEntries(d.itens.map((i) => [i.cod_inc_cp, i.papel])), {
  "11": "Base analítica", "21": "Base analítica",
  "31": "Não entra no total", "00": "Não entra no total",
});
assert.equal(d.totais.base_analitica, 180.30);
assert.equal(d.totais.itens_base_analitica, 3);
assert.equal(d.totais.valor_tributado_base_analitica, 180.30);
assert.equal(d.totais.base_s5001_tp11, 150.30);
assert.deepEqual(d.bases_s5001.map((b) => [b.tp_valor, b.papel]), [
  [11, "Base S-5001"], [21, "Não entra no total"],
]);
assert.ok(!JSON.stringify(d).includes("cpf_hash"));
assert.ok(chamadas.some((u) => u.includes("cpf_mascarado=eq.")));

// Origem/competência inválidas.
res = mockRes();
await moduloHandler({ method: "GET", headers: { cookie }, query: { nome: "detalhe", origem: "x", competencia: "2026-06" } }, res);
assert.equal(res.statusCode, 400);

// Exportação.
const { gerarCsv, gerarXlsx } = await import("../public/exportar.js");
const cols = ["competencia", "cpf_mascarado", "valor_verba"];
const linhas = [{ competencia: "2026-06", cpf_mascarado: "***.123.456-**", valor_verba: 1384245.92 }];
const csv = gerarCsv(cols, linhas, (c) => c.toUpperCase());
assert.match(csv, /COMPETENCIA;CPF_MASCARADO;VALOR_VERBA/);
assert.match(csv, /1384245,92/);
const xlsx = gerarXlsx(cols, linhas, { aba: "Conferência S-5001" });
assert.equal(xlsx[0], 0x50); assert.equal(xlsx[1], 0x4b); // PK zip
const textoZip = new TextDecoder().decode(xlsx);
assert.match(textoZip, /xl\/worksheets\/sheet1\.xml/);
assert.match(textoZip, /1384245\.92/);
assert.match(textoZip, /Conferência S-5001/);

// Front: olho senha/CPF, títulos, totais e clique analítico presentes.
const [html, app, css] = await Promise.all([
  readFile(new URL("../public/index.html", import.meta.url), "utf8"),
  readFile(new URL("../public/app.js", import.meta.url), "utf8"),
  readFile(new URL("../public/style.css", import.meta.url), "utf8"),
]);
assert.match(html, /<title>Subverta \| Apurador de Verbas Indenizatórias<\/title>/);
assert.match(html, /id="login-olho"/);
assert.match(app, /Mostrar CPF/);
assert.match(app, /TOTAL \(tela\)/);
assert.match(app, /abrirDetalhe/);
assert.match(app, /Exportar XLSX/);
assert.match(app, /"tp_valor"/);
assert.match(app, /TOTAL BASE S-5001 \(tpValor 11\)/);
assert.match(app, /tpvalor-informativo/);
assert.match(app, /TOTAL BASE ANALÍTICA \(codIncCP 11–14\/21\/22\)/);
assert.match(app, /codinc-base/);
assert.match(app, /codinc-informativo/);
// Visual leve: informativo/base só cor da letra, sem fundo carregado;
// primeira coluna enxuta e rótulo do total ocupando colunas de texto.
assert.match(css, /tr\.codinc-informativo td\{background:transparent;color:var\(--erro\)/);
assert.match(css, /tr\.tpvalor-informativo td\{background:transparent;color:var\(--erro\)/);
assert.doesNotMatch(css, /tr\.(?:codinc|tpvalor)-informativo td\{[^}]*--erro-bg/);
assert.match(css, /\.wrap\.detalhe-col-estreita th:first-child/);
assert.match(app, /classeTabela: "detalhe-col-estreita"/);
assert.match(app, /colspanRotulo: 4/);
assert.match(app, /colspanRotulo: 2/);
assert.match(css, /dialog\.consulta\.detalhe \.consulta-cabeca\{[^}]*position:sticky;top:0/);

console.log("detalhe/exportar ok: composição agregada, CSV e XLSX sem biblioteca");
