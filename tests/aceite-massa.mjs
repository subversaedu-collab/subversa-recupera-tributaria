// Aceite com a massa real local (não roda no CI sem a massa):
//   MASSA_DIR=... CADASTRO_JSON=... node tests/aceite-massa.mjs
// Sem massa/cadastro no caminho padrão, pula com aviso. CPF nunca é impresso.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { COD_ANALITICA, montarCarga, parseXml, r2, rubricasDoCadastro } from "../public/parser.js";

const massaDir = process.env.MASSA_DIR || join(process.env.HOME, "workspace/projetos/apurador/baseinicial/43512693");
const cadastroJson = process.env.CADASTRO_JSON || join(process.env.HOME, "workspace/your_files/apurador-verbas/cadastro-s1010-excel-v111.json");
if (!existsSync(massaDir) || !existsSync(cadastroJson)) {
  console.log("aceite-massa: massa/cadastro não encontrados, pulando (defina MASSA_DIR e CADASTRO_JSON)");
  process.exit(0);
}
const arquivos = readdirSync(massaDir).filter((f) => f.toLowerCase().endsWith(".xml"));
const eventos = arquivos.map((f) => parseXml(readFileSync(join(massaDir, f), "utf8"))).filter(Boolean);
const cadastro = rubricasDoCadastro(JSON.parse(readFileSync(cadastroJson, "utf8")));
const carga = await montarCarga({ eventos, rubricasCadastro: cadastro });

const comp = "2026-06";
let analitica = 0, s5001 = 0, darf = null;
for (const ev of carga.eventos) {
  if (!ev.vigente || ev.competencia !== comp) continue;
  for (const i of ev.itens) if (COD_ANALITICA.has(i.cod_inc_cp)) analitica = r2(analitica + i.valor_verba);
  for (const b of ev.bases) if (b.tp_valor >= 11 && b.tp_valor <= 14) s5001 = r2(s5001 + b.valor);
  if (ev.fechamento?.vigente) darf = ev.fechamento.darf;
}
console.log(`aceite-massa ${comp}: arquivos=${arquivos.length} eventos=${carga.eventos.length} rubricas=${carga.rubricas.length} analitica=${analitica.toFixed(2)} s5001=${s5001.toFixed(2)} darf=${darf?.toFixed(2)} alertas=${carga.alertas.length}`);
assert.equal(analitica, 1384245.92, "analítica 2026-06 confere com o Excel");
assert.equal(s5001, 1341079.24, "S-5001 2026-06 confere com o Excel");
assert.equal(darf, 345467.24, "DARF 2026-06 confere com a DCTFWeb");
assert.ok(!JSON.stringify(carga.eventos.slice(0, 50)).match(/"cpf":/), "sem CPF completo na carga");
console.log("aceite-massa: 2026-06 analítica/S-5001/DARF conferem com Excel/DCTFWeb");
