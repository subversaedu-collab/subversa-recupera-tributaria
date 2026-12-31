import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/style.css", import.meta.url), "utf8");
for (const t of ["Painel","Importação","Conciliação RGPS","Cadastros","RPPS · S-1202","Administração"])
  assert.ok(app.includes(t), `contexto ${t}`);
for (const id of ["dashboard","importar","conf5001","conf5011","match","alertas","rubricas","regras","rpps","usuarios"])
  assert.ok(app.includes(`id: "${id}"`), `módulo ${id}`);
assert.ok(html.includes('id="menu-lateral"') && html.includes('id="menu-abrir"'));
assert.ok(app.includes("aria-expanded") && app.includes("aria-current"));
assert.ok(app.includes("fora do consolidado") && app.includes("aguardando validação"));
assert.ok(app.includes("894,661.72") && app.includes("nenhum número inventado"));
assert.ok(!/id: "rpps"[^}]*rota: "\/api/.test(app), "RPPS não busca API (lazy/placeholder)");
assert.ok(app.includes("Regras_Codigos") && app.includes("menu-recolhido"), "regras + basculante desktop");
assert.ok(html.includes('id="usuario-email"') && html.includes('id="tema"'), "cabeçalho logado/tema");
assert.ok(!/<header[\s\S]*?>Sair<\/button>/.test(html), "sem botão Sair no cabeçalho");
assert.ok(
  html.indexOf('id="menu-lateral"') < html.indexOf('id="usuario-email-menu"') &&
  html.indexOf('id="usuario-email-menu"') < html.indexOf('id="sair"') &&
  html.includes(">Logout</button>"),
  "usuário logado e Logout no final do menu lateral",
);
assert.ok(app.includes('querySelector("#usuario-email-menu")') && app.includes("emailMenu.textContent"), "email pintado também no menu");
assert.ok(!css.includes(".usuario-email{display:none}"), "usuário logado visível no celular");
assert.ok(css.includes(".menu-rodape") && css.includes("margin-top:auto"), "rodapé do menu preso ao final");
assert.ok(css.includes(".menu-lateral") && css.includes("@media(max-width:900px)") && css.includes("menu-recolhido"));
console.log("menu-lateral ok");
