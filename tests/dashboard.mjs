import assert from "node:assert/strict";
import { montarDashboard, janela60 } from "../lib/dashboard.js";
assert.equal(janela60("2026-11")[0],"2021-12"); assert.equal(janela60("2026-11").length,60);
const d=montarDashboard([{competencia:"2026-06",soma_base_analitica:1384245.92,soma_base_s5001:1341079.24,total_guia_darf:345467.24,base_candidata:4754.0,credito_potencial:998.54,credito_provado_match:0,qtd_cpfs_match:0,qtd_itens:90,qtd_cpfs:80}]);
assert.equal(d.janela.com_dados,1); assert.equal(d.totais.credito_potencial,998.54);
assert.equal(d.totais.credito_elegivel,null); assert.equal(d.totais.comprovado_liquido,null);
assert.equal(d.meses.find(x=>x.competencia==="2026-06").status,"CONFERIDO");
assert.ok(!JSON.stringify(d).includes("cpf_mascarado"));
console.log("dashboard resumo60: janela, potencial papel e camadas pendentes ok");
