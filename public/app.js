// Front do apurador: dashboard limpo de módulos/cards, uma tela por cenário
// e registros só populam ao clicar para ver (lazy, como abrir as abas do
// Excel). Nenhuma chave do Supabase no navegador: login e dados passam pelas
// rotas /api/* com cookie HttpOnly de sessão. Tema claro/escuro com toggle
// persistente em localStorage (o <head> aplica antes da pintura).
import { dividirEventosImportacao, eventosDoEstado, montarCarga, parseCsvCadastro, parseXml, rubricasDoCadastro } from "./parser.js";
import { baixarArquivo, gerarCsv, gerarXlsx } from "./exportar.js";

const CONTEXTOS = [
  { id: "painel", titulo: "Painel", desc: "Visão geral e resumo" },
  { id: "importacao", titulo: "Importação", desc: "Carga da massa do eSocial" },
  { id: "conciliacao", titulo: "Conciliação RGPS", desc: "S-5001, S-5011 e crédito provado" },
  { id: "cadastros", titulo: "Cadastros", desc: "Tabelas e regras de referência" },
  { id: "rpps", titulo: "RPPS · S-1202", desc: "Módulo separado, fora do consolidado" },
  { id: "administracao", titulo: "Administração", desc: "Acesso e usuários" },
];
const MODULOS = [
  { id: "dashboard", contexto: "painel", icone: "◫", titulo: "Dashboard · Resumo 60 meses", desc: "Potencial, provado, cobertura e competências", rota: "/api/modulo?nome=dashboard" },
  { id: "importar", contexto: "importacao", icone: "⇪", titulo: "Importar XML", desc: "Parser no navegador; só agregados vão ao banco", rota: null },
  { id: "conf5001", contexto: "conciliacao", icone: "≡", titulo: "Conferência S-5001", desc: "Analítica × totalizador por CPF", rota: "/api/modulo?nome=conf5001" },
  { id: "conf5011", contexto: "conciliacao", icone: "▦", titulo: "Conferência S-5011", desc: "Fechamento vigente, DARF e as 14 colunas do Excel", rota: "/api/modulo?nome=conf5011" },
  { id: "match", contexto: "conciliacao", icone: "✓", titulo: "CPFs_Match", desc: "Crédito provado, tolerância de 1%", rota: "/api/modulo?nome=match" },
  { id: "alertas", contexto: "conciliacao", icone: "!", titulo: "Alertas", desc: "tpValor e rubricas desconhecidos", rota: "/api/modulo?nome=alertas" },
  { id: "rubricas", contexto: "cadastros", icone: "☰", titulo: "Cadastro S-1010", desc: "Rubricas, triagem e CRUD manual", rota: "/api/modulo?nome=rubricas" },
  { id: "regras", contexto: "cadastros", icone: "§", titulo: "Regras e códigos", desc: "Regras_Codigos, triagem e regimes", rota: null },
  { id: "rpps", contexto: "rpps", icone: "◇", titulo: "RPPS · S-1202", desc: "Exercício agregado · aguardando validação", rota: null },
  { id: "usuarios", contexto: "administracao", icone: "⚿", titulo: "Usuários de login", desc: "Criar, desativar e definir administradores", rota: "/api/usuarios" },
];

const dashboard = document.querySelector("#dashboard");
const cards = document.querySelector("#cards");
const secao = document.querySelector("#modulo");
const titulo = document.querySelector("#modulo-titulo");
const descricao = document.querySelector("#modulo-desc");
const corpo = document.querySelector("#modulo-corpo");
const login = document.querySelector("#login");
const sair = document.querySelector("#sair");
const emailTopo = document.querySelector("#usuario-email");
const emailMenu = document.querySelector("#usuario-email-menu");
const menuLateral = document.querySelector("#menu-lateral");
const menuNav = document.querySelector("#menu-nav");
const menuFundo = document.querySelector("#menu-fundo");
const btnMenuAbrir = document.querySelector("#menu-abrir");
let moduloAtivo = null;

// ---- tema claro/escuro ----
const btnTema = document.querySelector("#tema");
function pintarTema() {
  const escuro = document.documentElement.dataset.theme === "dark";
  document.querySelector("#tema-icone").textContent = escuro ? "☀" : "☾";
  document.querySelector("#tema-texto").textContent = escuro ? "Claro" : "Escuro";
  btnTema.setAttribute("aria-pressed", String(escuro));
}
btnTema.addEventListener("click", () => {
  const novo = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = novo;
  try { localStorage.setItem("apurador-tema", novo); } catch { /* sem persistência */ }
  pintarTema();
});
pintarTema();

// ---- sessão / telas ----
function mostrarLogin(mensagem = "") {
  login.hidden = false;
  dashboard.hidden = true;
  secao.hidden = true;
  sair.hidden = true;
  emailTopo.hidden = true;
  emailTopo.textContent = "";
  emailMenu.textContent = "";
  menuLateral.hidden = true;
  btnMenuAbrir.hidden = true;
  document.body.classList.remove("com-menu", "menu-aberto", "menu-recolhido");
  moduloAtivo = null; pintarMenu();
  document.querySelector("#login-erro").textContent = mensagem;
  document.querySelector("#login-email").focus();
}

function mostrarDashboard(usuario) {
  login.hidden = true;
  dashboard.hidden = false;
  secao.hidden = true;
  sair.hidden = false;
  menuLateral.hidden = false;
  btnMenuAbrir.hidden = false;
  document.body.classList.add("com-menu");
  document.body.classList.remove("menu-aberto", "menu-recolhido");
  btnMenuAbrir.setAttribute("aria-expanded", "true");
  moduloAtivo = null; pintarMenu();
  const rotuloUsuario = usuario?.email || "Usuário logado";
  emailTopo.textContent = rotuloUsuario;
  emailTopo.title = rotuloUsuario;
  emailTopo.hidden = false;
  emailMenu.textContent = rotuloUsuario;
  emailMenu.title = rotuloUsuario;
  window.scrollTo({ top: 0 });
}

async function conferirSessao() {
  try {
    const r = await fetch("/api/login");
    const dados = await r.json();
    if (dados.autenticado) return mostrarDashboard(dados.usuario);
    mostrarLogin(dados.configurado ? "" : "Autenticação ainda não configurada. Avise o administrador.");
  } catch {
    mostrarLogin("Não consegui falar com a API de login.");
  }
}

document.querySelector("#login-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const email = document.querySelector("#login-email").value.trim();
  const senha = document.querySelector("#login-senha").value;
  const botao = ev.target.querySelector("button[type=submit]");
  botao.disabled = true;
  try {
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, senha }),
    });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(dados.erro || r.status);
    document.querySelector("#login-senha").value = "";
    mostrarDashboard(dados.usuario);
  } catch (e) {
    mostrarLogin(e.message === "email ou senha inválidos" ? "Email ou senha inválidos." : `Não entrou: ${e.message}`);
  } finally { botao.disabled = false; }
});

sair.addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" }).catch(() => {});
  mostrarLogin();
});

// Olho da senha (padrão login): mostrar/ocultar sem enviar nada.
const olhoSenha = document.querySelector("#login-olho");
const campoSenha = document.querySelector("#login-senha");
function pintarOlhoSenha() {
  const visivel = campoSenha.type === "text";
  olhoSenha.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>${visivel ? '<path d="m4 4 16 16"/>' : ""}</svg>`;
  olhoSenha.setAttribute("aria-pressed", String(visivel));
  olhoSenha.setAttribute("aria-label", visivel ? "Ocultar senha" : "Mostrar senha");
  olhoSenha.title = visivel ? "Ocultar senha" : "Mostrar senha";
}
olhoSenha.addEventListener("click", () => {
  campoSenha.type = campoSenha.type === "password" ? "text" : "password";
  pintarOlhoSenha();
  campoSenha.focus();
});
pintarOlhoSenha();

conferirSessao();

// ---- formatação ----
const fmt = (v) => typeof v === "number"
  ? v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : (v ?? "");
// Quantidade/contagem não é moeda: inteiro agrupado, sem casa decimal.
const fmtQuantidade = (v) => Number.isFinite(Number(v)) && v !== "" && v != null
  ? Math.round(Number(v)).toLocaleString("en-US", { maximumFractionDigits: 0 })
  : (v ?? "");
const COLUNAS_QUANTIDADE = new Set([
  "rubricas", "eventos_gravados", "ignorados", "alertas", "cpfs_match",
  "itens", "cpfs", "ide_tab_rubr", "nat_rubr", "tp_rubr", "cod_inc_cp", "tp_valor",
]);
const ehQuantidade = (c) => COLUNAS_QUANTIDADE.has(c) || c.startsWith("qtd_") || c.startsWith("quantidade");
const fmtData = (v) => {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v)
    : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};
const ROTULOS = {
  competencia: "Competência", soma_base_analitica: "Soma base analítica",
  soma_base_s5001: "Soma base S-5001", dif_analitica_x_s5001: "Dif. analítica × S-5001",
  base_patronal_s5011: "Base patronal S-5011", dif_s5001_x_s5011: "Dif. S-5001 × S-5011",
  aliq_rat: "Alíq. RAT", fap: "FAP", patronal_total_s5011: "Patronal total",
  rat_ajustado_s5011: "RAT ajustado", terceiros_s5011: "Terceiros",
  aliquota_efetiva_real: "Alíquota efetiva", segurados_1082_1099: "Segurados 1082/1099",
  total_guia_darf: "Total guia DARF", cpf_mascarado: "CPF", valor_verba: "Valor verba",
  base_inss_analitica: "Base INSS analítica", base_inss_s5001: "Base INSS S-5001",
  diferenca: "Diferença", inss_segurado_s5001: "INSS segurado S-5001",
  base_efetivamente_tributada: "Base efetivamente tributada",
  base_candidata_credito: "Base candidata a crédito", credito_potencial_cpf: "Crédito potencial",
  ide_tab_rubr: "ideTabRubr", cod_rubr: "codRubr", ini_valid: "iniValid",
  fim_valid: "fimValid", descricao: "Descrição", nat_rubr: "natRubr",
  tp_rubr: "tpRubr", cod_inc_cp: "codIncCP", triagem: "Triagem",
  triagem_manual: "Manual", tipo: "Tipo", detalhe: "Detalhe",
  resolvido: "Resolvido", criado_em: "Criado em", tipo:"Tipo", status:"Cobertura", analitica:"Base analítica", s5001:"Base S-5001", darf:"DARF", base_candidata:"Base candidata", potencial:"Potencial", provado_match:"Provado match", cpfs_match:"CPFs match", itens:"Itens", cpfs:"CPFs", tp_valor:"tpValor", papel:"Papel", valor:"Valor", valor_tributado:"Valor tributado",
};
const rotulo = (c) => ROTULOS[c] || c.replaceAll("_", " ");
const COLUNAS_TEXTO = new Set(["competencia", "cpf_mascarado", "descricao", "detalhe", "tipo", "cod_rubr", "triagem", "papel"]);

// ---- menu lateral por contexto + painel (não busca nada até clicar) ----
function fecharMenuMobile() {
  document.body.classList.remove("menu-aberto");
  menuFundo.hidden = true;
  btnMenuAbrir.setAttribute("aria-expanded", "false");
}
btnMenuAbrir.addEventListener("click", () => {
  // Basculante: no celular vira gaveta; no desktop recolhe/expande a lateral.
  if (window.matchMedia("(max-width: 900px)").matches) {
    const abrirMenu = !document.body.classList.contains("menu-aberto");
    document.body.classList.toggle("menu-aberto", abrirMenu);
    menuFundo.hidden = !abrirMenu;
    btnMenuAbrir.setAttribute("aria-expanded", String(abrirMenu));
  } else {
    const recolhido = document.body.classList.toggle("menu-recolhido");
    btnMenuAbrir.setAttribute("aria-expanded", String(!recolhido));
  }
});
document.querySelector("#menu-fechar").addEventListener("click", fecharMenuMobile);
menuFundo.addEventListener("click", fecharMenuMobile);
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") fecharMenuMobile(); });

function pintarMenu() {
  menuNav.querySelectorAll("[data-modulo]").forEach((b) => {
    const ativo = b.dataset.modulo === moduloAtivo;
    b.classList.toggle("ativo", ativo);
    if (ativo) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
}
function irPainel() {
  moduloAtivo = null; pintarMenu(); fecharMenuMobile();
  secao.hidden = true; dashboard.hidden = false;
  corpo.replaceChildren();
  window.scrollTo({ top: 0 });
}
{
  const inicio = document.createElement("button");
  inicio.type = "button"; inicio.className = "menu-inicio";
  inicio.innerHTML = `<span aria-hidden="true">⌂</span> Painel`;
  inicio.addEventListener("click", irPainel);
  menuNav.append(inicio);
  for (const ctx of CONTEXTOS) {
    const grupo = document.createElement("div");
    grupo.className = "menu-grupo";
    const cabeca = document.createElement("button");
    cabeca.type = "button"; cabeca.className = "menu-grupo-cabeca";
    cabeca.setAttribute("aria-expanded", "true");
    cabeca.innerHTML = `<span></span><i aria-hidden="true">▾</i>`;
    cabeca.querySelector("span").textContent = ctx.titulo;
    const lista = document.createElement("div");
    lista.className = "menu-sub";
    cabeca.addEventListener("click", () => {
      const aberto = cabeca.getAttribute("aria-expanded") === "true";
      cabeca.setAttribute("aria-expanded", String(!aberto));
      lista.hidden = aberto;
    });
    for (const m of MODULOS.filter((x) => x.contexto === ctx.id)) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "menu-item"; b.dataset.modulo = m.id;
      b.innerHTML = `<span class="menu-icone" aria-hidden="true"></span><span class="menu-item-texto"><b></b><small></small></span>`;
      b.querySelector(".menu-icone").textContent = m.icone;
      b.querySelector("b").textContent = m.titulo;
      b.querySelector("small").textContent = m.desc;
      b.addEventListener("click", () => { fecharMenuMobile(); abrir(m); });
      lista.append(b);
    }
    grupo.append(cabeca, lista);
    menuNav.append(grupo);
  }
}
for (const ctx of CONTEXTOS) {
  const cabeca = document.createElement("div");
  cabeca.className = "cards-contexto";
  cabeca.innerHTML = `<h3></h3><p></p>`;
  cabeca.querySelector("h3").textContent = ctx.titulo;
  cabeca.querySelector("p").textContent = ctx.desc;
  cards.append(cabeca);
  for (const m of MODULOS.filter((x) => x.contexto === ctx.id)) {
    const b = document.createElement("button");
    b.className = "card" + (m.id === "rpps" ? " card-rpps" : "");
    b.type = "button";
    b.innerHTML = `<span class="card-icone" aria-hidden="true"></span><span class="card-contexto"></span><h3></h3><p></p><span class="card-acao">Abrir →</span>`;
    b.querySelector(".card-icone").textContent = m.icone;
    b.querySelector(".card-contexto").textContent = ctx.titulo;
    b.querySelector("h3").textContent = m.titulo;
    b.querySelector("p").textContent = m.desc;
    b.addEventListener("click", () => abrir(m));
    cards.append(b);
  }
}

document.querySelector("#voltar").addEventListener("click", irPainel);

async function abrir(m) {
  moduloAtivo = m.id; pintarMenu();
  dashboard.hidden = true;
  secao.hidden = false;
  titulo.textContent = m.titulo;
  descricao.textContent = m.desc;
  window.scrollTo({ top: 0 });
  if (m.id === "importar") return telaImportar();
  if (m.id === "rpps") return telaRpps();
  if (m.id === "regras") return telaRegras();
  corpo.innerHTML = `<div class="painel estado"><div class="girando"></div>Carregando ${m.titulo}…</div>`;
  try {
    const r = await fetch(m.rota);
    const dados = await r.json().catch(() => ({}));
    if (r.status === 401) return mostrarLogin("Sessão expirada. Entre de novo.");
    if (!r.ok) throw new Error(dados.erro || r.status);
    if (m.id === "dashboard") return telaDashboard(dados.dashboard);
    if (m.id === "rubricas") return telaRubricas(dados.linhas || []);
    if (m.id === "usuarios") return telaUsuarios(dados);
    const clicavel = ["conf5001", "match", "conf5011"].includes(m.id);
    corpo.replaceChildren(tabelaComBusca(dados.linhas || [], m.id, {
      aoClicarLinha: clicavel ? (linha) => abrirDetalhe(m.id, linha) : null,
    }));
  } catch (e) {
    corpo.innerHTML = `<div class="painel"><p class="erro">Não populou: ${e.message}. Confira a configuração da Base.</p></div>`;
  }
}

// ---- totais e exportação das grades ----
// Soma só coluna de valor/quantidade: código, alíquota e FAP não somam.
const COLUNAS_SEM_TOTAL = new Set([
  "ide_tab_rubr", "nat_rubr", "tp_rubr", "cod_inc_cp", "tp_valor",
  "aliq_rat", "fap", "aliquota_efetiva_real", "percentual_honorarios", "papel",
]);
const somavel = (c) => !COLUNAS_SEM_TOTAL.has(c) && !COLUNAS_TEXTO.has(c);
function totaisDasLinhas(linhas, cols) {
  const totais = {};
  for (const c of cols) {
    if (!somavel(c)) continue;
    const valores = linhas.map((l) => l[c]).filter((v) => typeof v === "number" && Number.isFinite(v));
    if (valores.length) totais[c] = Math.round(valores.reduce((a, b) => a + b, 0) * 100) / 100;
  }
  return totais;
}
function linhaTotal(linhas, cols, rotuloTotal = "TOTAL (filtro)") {
  const totais = totaisDasLinhas(linhas, cols);
  if (!Object.keys(totais).length) return null;
  const linha = {};
  cols.forEach((c, i) => { linha[c] = i === 0 ? rotuloTotal : (totais[c] ?? null); });
  return linha;
}
function botoesExportar(nomeArquivo, obter) {
  const grupo = document.createElement("span");
  grupo.className = "exportar-grupo";
  const fazer = (formato) => () => {
    const { colunas, linhas, aba } = obter();
    if (!linhas.length) return;
    if (formato === "csv") {
      baixarArquivo(`${nomeArquivo}.csv`, gerarCsv(colunas, linhas, rotulo), "text/csv;charset=utf-8");
    } else {
      baixarArquivo(`${nomeArquivo}.xlsx`,
        new Blob([gerarXlsx(colunas, linhas, { rotulo, aba: aba || nomeArquivo })],
          { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    }
  };
  grupo.append(
    botaoMini("Exportar CSV", "btn-fantasma", fazer("csv")),
    botaoMini("Exportar XLSX", "btn-fantasma", fazer("xlsx")),
  );
  return grupo;
}
function botaoOlhoCpf(mostrar, aoAlternar) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn btn-mini btn-fantasma btn-olho-cpf";
  const pintar = () => {
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>${mostrar ? "" : '<path d="m4 4 16 16"/>'}</svg>`;
    b.append(document.createTextNode(mostrar ? "Ocultar CPF" : "Mostrar CPF"));
    b.setAttribute("aria-pressed", String(mostrar));
    b.title = mostrar ? "Ocultar CPF mascarado" : "Mostrar CPF mascarado";
  };
  pintar();
  b.addEventListener("click", () => { mostrar = !mostrar; pintar(); aoAlternar(mostrar); });
  return b;
}

// ---- tabela legível com busca (desktop e mobile, rolagem com cabeçalho fixo) ----
function tabela(linhas, opcoes = {}) {
  if (!linhas.length) {
    const p = document.createElement("div");
    p.className = "painel estado";
    p.textContent = opcoes.vazio || "Sem registros ainda.";
    return p;
  }
  const cols = opcoes.colunas || Object.keys(linhas[0]);
  const frag = document.createDocumentFragment();
  const wrap = document.createElement("div");
  wrap.className = "wrap" + (opcoes.classeTabela ? " " + opcoes.classeTabela : "");
  const t = document.createElement("table");
  const thead = document.createElement("thead");
  const trh = document.createElement("tr");
  for (const c of cols) {
    const th = document.createElement("th");
    th.textContent = rotulo(c);
    if (COLUNAS_TEXTO.has(c)) th.className = "txt";
    trh.append(th);
  }
  if (opcoes.acoes) { const th = document.createElement("th"); th.textContent = "AÇÃO"; th.className = "acao-col"; trh.append(th); }
  thead.append(trh);
  const tb = document.createElement("tbody");
  for (const linha of linhas) {
    const tr = document.createElement("tr");
    if (opcoes.classeLinha) tr.className = opcoes.classeLinha(linha) || "";
    for (const c of cols) {
      const td = document.createElement("td");
      if (COLUNAS_TEXTO.has(c)) td.className = "txt";
      const v = linha[c];
      if (c === "triagem" && v) {
        const s = document.createElement("span");
        s.className = "selo " + (v === "PRIORITARIA" ? "ok" : v === "EXCLUIR" ? "erro" : "aviso");
        s.textContent = v;
        td.append(s);
      } else if (typeof v === "boolean") {
        const s = document.createElement("span");
        s.className = "selo " + (v ? "ac" : "");
        s.textContent = v ? "sim" : "não";
        td.append(s);
      } else if (c === "cpf_mascarado" && opcoes.mostrarCpf === false) {
        td.textContent = "•••.•••.•••-••";
        td.classList.add("cpf-oculto");
      } else if (c.endsWith("_em") || c === "criado_em") {
        td.textContent = fmtData(v);
      } else {
        td.textContent = ehQuantidade(c) ? fmtQuantidade(v) : fmt(v);
      }
      tr.append(td);
    }
    if (opcoes.acoes) {
      const td = document.createElement("td");
      td.className = "acao-col";
      const div = document.createElement("div");
      div.className = "acoes-linha";
      div.append(...opcoes.acoes(linha));
      td.append(div);
      tr.append(td);
    }
    if (opcoes.aoClicarLinha) {
      tr.classList.add("linha-clicavel");
      tr.tabIndex = 0;
      tr.title = "Clique para ver os registros que compõem o total";
      tr.addEventListener("click", (ev) => {
        if (ev.target.closest("button,a,input,select")) return;
        opcoes.aoClicarLinha(linha);
      });
      tr.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); opcoes.aoClicarLinha(linha); }
      });
    }
    tb.append(tr);
  }
  t.append(thead, tb);
  if (opcoes.totais) {
    const total = linhaTotal(opcoes.totais.linhas, cols, opcoes.totais.rotulo);
    if (total) {
      const tfoot = document.createElement("tfoot");
      const tr = document.createElement("tr");
      // Rótulo longo pode ocupar as colunas de texto (colspanRotulo) para
      // não alargar a primeira coluna; os totais numéricos não mudam.
      const colspanRotulo = Math.min(Math.max(opcoes.totais.colspanRotulo || 1, 1), cols.length);
      cols.forEach((c, i) => {
        if (i > 0 && i < colspanRotulo) return;
        const td = document.createElement("td");
        if (i === 0) { td.textContent = total[c]; td.colSpan = colspanRotulo; }
        else if (total[c] != null) td.textContent = ehQuantidade(c) ? fmtQuantidade(total[c]) : fmt(total[c]);
        tr.append(td);
      });
      if (opcoes.acoes) tr.append(document.createElement("td"));
      tfoot.append(tr);
      t.append(tfoot);
    }
  }
  wrap.append(t);
  const dica = document.createElement("p");
  dica.className = "rolagem-dica";
  dica.textContent = "Arraste a tabela para o lado para ver todas as colunas.";
  frag.append(wrap, dica);
  return frag;
}

function tabelaComBusca(linhas, moduloId, opcoes = {}) {
  const frag = document.createDocumentFragment();
  const barra = document.createElement("div");
  barra.className = "tabela-barra";
  barra.innerHTML = `<input class="busca" type="search" placeholder="Filtrar (competência, CPF, texto…)">
    <span class="contagem" role="status"></span>`;
  const area = document.createElement("div");
  const contagem = barra.querySelector(".contagem");
  const cols = opcoes.colunas || (linhas.length ? Object.keys(linhas[0]).filter((c) => !c.startsWith("_")) : []);
  const temCpf = cols.includes("cpf_mascarado");
  let mostrarCpf = false; // CPF mascarado nasce oculto; olho mostra
  let filtradasAtuais = linhas;
  const linhasExportacao = () => {
    const total = linhaTotal(filtradasAtuais, cols);
    const dados = filtradasAtuais.map((l) => {
      const copia = {};
      for (const c of cols) copia[c] = c === "cpf_mascarado" && !mostrarCpf ? "•••.•••.•••-••" : l[c];
      return copia;
    });
    return total ? [...dados, total] : dados;
  };
  const desenhar = (filtradas) => {
    filtradasAtuais = filtradas;
    const exibidas = filtradas.slice(0, 300);
    // Total do filtro = total do que está populado/exibido na tela agora.
    area.replaceChildren(tabela(exibidas, {
      colunas: cols.length ? cols : undefined,
      mostrarCpf,
      aoClicarLinha: opcoes.aoClicarLinha,
      totais: { linhas: exibidas, rotulo: "TOTAL (tela)" },
      vazio: linhas.length ? "Nada bate com o filtro." : "Sem registros ainda — importe os XMLs para popular.",
    }));
    contagem.textContent = `${fmtQuantidade(filtradas.length)} registro(s)`
      + (filtradas.length > exibidas.length ? ` · mostrando ${fmtQuantidade(exibidas.length)}, refine o filtro` : "")
      + (opcoes.aoClicarLinha ? " · clique numa linha para abrir a composição" : "");
  };
  if (temCpf) barra.append(botaoOlhoCpf(mostrarCpf, (v) => { mostrarCpf = v; desenhar(filtradasAtuais); }));
  barra.append(botoesExportar(moduloId || "apurador", () => ({
    colunas: cols, linhas: linhasExportacao(), aba: moduloId || "Dados",
  })));
  barra.querySelector(".busca").addEventListener("input", (ev) => {
    const q = ev.target.value.trim().toLowerCase();
    desenhar(q ? linhas.filter((l) => Object.values(l).join(" ").toLowerCase().includes(q)) : linhas);
  });
  desenhar(linhas);
  frag.append(barra, area);
  return frag;
}

// Popup analítico: composição do total da linha (tabela dinâmica do Excel).
async function abrirDetalhe(origem, linha) {
  document.querySelector("dialog.consulta")?.remove();
  const dlg = document.createElement("dialog");
  dlg.className = "consulta detalhe";
  const cabeca = document.createElement("div");
  cabeca.className = "consulta-cabeca";
  const h = document.createElement("h3");
  h.textContent = `Composição · ${linha.competencia || ""}${linha.cpf_mascarado ? " · " + linha.cpf_mascarado : ""}`;
  const fechar = botaoMini("Fechar", "btn-fantasma", () => dlg.close());
  cabeca.append(h, fechar);
  const corpoDlg = document.createElement("div");
  corpoDlg.className = "consulta-corpo";
  corpoDlg.innerHTML = `<div class="estado"><div class="girando"></div>Buscando registros que compõem o total…</div>`;
  dlg.append(cabeca, corpoDlg);
  dlg.addEventListener("click", (ev) => { if (ev.target === dlg) dlg.close(); });
  document.body.append(dlg);
  dlg.showModal();
  fechar.focus();
  try {
    const params = new URLSearchParams({ nome: "detalhe", origem, competencia: linha.competencia || "" });
    if (linha.cpf_mascarado) params.set("cpf", linha.cpf_mascarado);
    const r = await fetch(`/api/modulo?${params}`);
    const dados = await r.json().catch(() => ({}));
    if (r.status === 401) { dlg.close(); return mostrarLogin("Sessão expirada. Entre de novo."); }
    if (!r.ok) throw new Error(dados.erro || r.status);
    const d = dados.detalhe;
    corpoDlg.replaceChildren();
    const resumo = document.createElement("p");
    resumo.className = "mut";
    resumo.textContent = `${fmtQuantidade(d.totais.itens)} item(ns) de movimento · base analítica (codIncCP 11–14/21/22) ${fmt(d.totais.base_analitica)}`
      + ` · base S-5001 (tpValor 11) ${fmt(d.totais.base_s5001_tp11)}`;
    corpoDlg.append(resumo);
    const secao = (tituloSecao, linhasSecao, colunas, opcoesSecao = {}) => {
      const h4 = document.createElement("h4");
      h4.textContent = tituloSecao;
      corpoDlg.append(h4, tabela(linhasSecao, {
        colunas, vazio: "Sem registros nesta parte.",
        totais: { linhas: linhasSecao, rotulo: "TOTAL" },
        ...opcoesSecao,
      }));
    };
    const COD_BASE_ANALITICA = new Set(["11", "12", "13", "14", "21", "22"]);
    const entraBaseAnalitica = (i) => {
      const s = String(i.cod_inc_cp ?? "").trim().replace(/\.0+$/, "");
      return COD_BASE_ANALITICA.has(/^\d{1,2}$/.test(s) ? s.padStart(2, "0") : s);
    };
    const itensBaseAnalitica = d.itens.filter(entraBaseAnalitica);
    secao("Itens de movimento por rubrica", d.itens,
      ["cod_rubr", "descricao", "cod_inc_cp", "papel", "itens", "valor_verba", "valor_tributado"], {
        // Mesma regra do tpValor: verde entra, vermelho é informativo.
        // Total só codIncCP 11–14/21/22 (base analítica).
        totais: { linhas: itensBaseAnalitica.length ? itensBaseAnalitica : [{ itens: 0, valor_verba: 0, valor_tributado: 0 }],
          rotulo: "TOTAL BASE ANALÍTICA (codIncCP 11–14/21/22)", colspanRotulo: 4 },
        classeTabela: "detalhe-col-estreita",
        classeLinha: (i) => entraBaseAnalitica(i) ? "codinc-base" : "codinc-informativo",
      });
    const basesTp11 = d.bases_s5001.filter((b) => Number(b.tp_valor) === 11);
    secao("Bases S-5001 por tpValor", d.bases_s5001, ["tp_valor", "papel", "itens", "valor"], {
      // Só tpValor 11 compõe a base S-5001; os demais são informativos.
      totais: { linhas: basesTp11.length ? basesTp11 : [{ itens: 0, valor: 0 }],
        rotulo: "TOTAL BASE S-5001 (tpValor 11)", colspanRotulo: 2 },
      classeTabela: "detalhe-col-estreita",
      classeLinha: (b) => Number(b.tp_valor) === 11 ? "tpvalor-base" : "tpvalor-informativo",
    });
    if (d.fechamento_s5011) {
      secao("Fechamento S-5011 da competência", [d.fechamento_s5011],
        Object.keys(d.fechamento_s5011).filter((c) => c !== "competencia"));
    }
    const nota = document.createElement("p");
    nota.className = "mut";
    nota.textContent = "Agregados por rubrica/tpValor, como o detalhe da tabela dinâmica. Nos itens, só codIncCP 11–14/21/22 compõe o total da base analítica; nas bases, só tpValor 11 compõe o total da base S-5001. Linhas em vermelho são informativas e ficam fora dos totais. CPF completo nunca sai da Base.";
    corpoDlg.append(nota);
  } catch (e) {
    corpoDlg.innerHTML = `<p class="erro">Não abriu a composição: ${e.message}</p>`;
  }
}

function botaoMini(texto, classe, aoClicar) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `btn btn-mini ${classe}`;
  b.textContent = texto;
  b.addEventListener("click", aoClicar);
  return b;
}

// ---- padrão CRUD: ícones da coluna AÇÃO (lápis, lupa, lixeira, incluir) ----
const ICONES = {
  editar: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  consultar: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  excluir: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
  incluir: '<path d="M12 5v14M5 12h14"/>',
};
function botaoIcone(tipo, rotuloAcao, aoClicar, perigo = false) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn-icone" + (perigo ? " perigo" : "");
  b.title = rotuloAcao;               // tooltip
  b.setAttribute("aria-label", rotuloAcao);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONES[tipo]}</svg>`;
  b.addEventListener("click", aoClicar);
  return b;
}
function botaoIncluir(texto, aoClicar) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn btn-primario btn-incluir";
  b.title = texto;
  b.setAttribute("aria-label", texto);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONES.incluir}</svg>`;
  b.append(document.createTextNode(texto));
  b.addEventListener("click", aoClicar);
  return b;
}
// Lupa: consulta somente leitura dos campos do registro.
function consultar(tituloConsulta, pares) {
  document.querySelector("dialog.consulta")?.remove();
  const dlg = document.createElement("dialog");
  dlg.className = "consulta";
  dlg.setAttribute("aria-label", tituloConsulta);
  const cabeca = document.createElement("div");
  cabeca.className = "consulta-cabeca";
  const h = document.createElement("h3");
  h.textContent = tituloConsulta;
  const fechar = botaoMini("Fechar", "btn-fantasma", () => dlg.close());
  cabeca.append(h, fechar);
  const corpoDlg = document.createElement("div");
  corpoDlg.className = "consulta-corpo";
  const dl = document.createElement("dl");
  dl.className = "detalhes";
  for (const [rot, valor] of pares) {
    const dt = document.createElement("dt"); dt.textContent = rot;
    const dd = document.createElement("dd"); dd.textContent = valor ?? "—";
    dl.append(dt, dd);
  }
  corpoDlg.append(dl);
  dlg.append(cabeca, corpoDlg);
  dlg.addEventListener("click", (ev) => { if (ev.target === dlg) dlg.close(); });
  document.body.append(dlg);
  dlg.showModal();
  fechar.focus();
}

// ---- Regras e códigos: leitura da Regras_Codigos, sem inventar tese ----
function telaRegras() {
  corpo.innerHTML = `
    <div class="aviso"><b>Fonte da regra:</b> aba <b>Regras_Codigos</b> do Excel,
    criada pelo diretor. A triagem manual no Cadastro S-1010 prevalece e fica
    auditável; mudar triagem sozinha não cria crédito patronal.</div>
    <section class="painel"><h3>Como a regra decide hoje</h3>
      <p class="mut">Rubrica candidata no exercício web: triagem
      <b>PRIORITARIA</b> ou <b>CONDICIONAL</b> com codIncCP 11–14.
      Salário-maternidade (codIncCP 21/22, S-5001 tpValor 19) fica fora da base
      candidata patronal desde a Nota Técnica 20/2020: potencial de papel pode
      aparecer, crédito provado no CPFs_Match não nasce sem tributação e pagamento.</p>
      <p class="mut">Regimes <b>RGPS</b> (CLT/INSS, comissionário, temporário),
      <b>RPPS</b> (servidor escriturário) e <b>OUTROS</b> aguardam confirmação do
      diretor antes de qualquer mudança de tratamento. RPPS S-1202 tem módulo
      próprio, fora do consolidado, até essa validação.</p>
      <p class="mut">Para transformar potencial em recuperável: validação
      jurídica, evidência, base excluível, pagamento dentro dos 60 meses e
      crédito já utilizado — registrado com quem alterou, quando e por quê.</p></section>`;
}

// ---- RPPS S-1202: módulo separado, fora do consolidado ----
// Placeholder honesto com o exercício agregado da massa piloto (30/12/2026,
// sem CPF). Não calcula recuperação: incidência FAPS/regime aguardam diretor.
function telaRpps() {
  corpo.innerHTML = `
    <div class="aviso"><b>Aguardando validação do diretor.</b> Este módulo fica
    <b>fora do consolidado geral</b> e não entra no Dashboard Resumo 60 meses.
    Se vira recuperação, e se entra no consolidado, é decisão separada.</div>
    <div class="kpis">
      <article class="kpi"><span>Massa piloto S-1202</span><strong>1,533</strong><small>arquivos · 780 servidores</small></article>
      <article class="kpi"><span>Competências reais</span><strong>2</strong><small>2026-06 e 2026-11</small></article>
      <article class="kpi"><span>CONDICIONAL</span><strong>R$ 894,661.72</strong><small>quase só Auxílio Alimentação · 772 CPFs</small></article>
      <article class="kpi"><span>PRIORITARIA</span><strong>R$ 72,965.70</strong><small>férias + 1/3</small></article>
      <article class="kpi"><span>Sem cadastro S-1010</span><strong>R$ 1,317,853.12</strong><small>rubricas 754/756/758 · tabela 03 · 2026-11</small></article>
      <article class="kpi"><span>Recuperação RPPS</span><strong>aguardando validação</strong><small>nenhum número inventado</small></article>
    </div>
    <section class="painel"><h3>Leitura do exercício</h3>
      <p class="mut">Cruzamento agregado do S-1202 com o Cadastro_S1010 do Excel V111,
      sem CPF. Pela triagem atual, tudo em codIncCP 00: pela lógica RGPS não há
      patronal a recuperar. A pergunta que decide é RPPS: a base do FAPS incide
      sobre essas rubricas?</p>
      <p class="mut">Tratamento diferenciado do padrão RGPS, tanto na apuração
      quanto numa eventual recuperação. Próximos passos dependem do diretor:
      regra FAPS/RPPS, histórico S-1010 das rubricas sem cadastro e fonte de
      pagamento/recolhimento.</p></section>`;
}

// ---- Importar XML: parser no navegador, só agregados vão ao banco ----
// Aceita pasta/arquivos XML misturados, Cadastro_S1010 do Excel (JSON/CSV,
// massa padrão de 470 rubricas) e o estado processado do exercício local
// (estado-apurador-*.json). XML bruto e CPF completo nunca saem daqui.
function telaImportar() {
  corpo.innerHTML = `
    <div class="painel">
      <h3>Carregar a massa do eSocial</h3>
      <p class="mut">Selecione a pasta ou os arquivos XML. Pode misturar o
      <b>Cadastro_S1010 do Excel</b> (JSON/CSV, massa padrão das 470 rubricas)
      e/ou o <b>estado processado</b> do exercício local (JSON).
      Movimento só S-1200/S-2299/S-2399; S-1010, S-5001, S-5011 e S-3000
      aproveitados; o resto é ignorado com alerta, como no Excel.
      Reimportar não duplica: protocolo é o índice único, sem zerar a base.</p>
      <div class="drop-grade">
        <label class="drop"><b>Pasta de XMLs</b>
          <span>Todos os XMLs da pasta, de uma vez</span>
          <input id="imp-pasta" type="file" webkitdirectory multiple></label>
        <label class="drop"><b>Arquivos soltos</b>
          <span>XML, cadastro JSON/CSV ou estado processado</span>
          <input id="imp-arquivos" type="file" multiple accept=".xml,.json,.csv"></label>
      </div>
      <div class="form-acoes">
        <button id="imp-enviar" type="button" class="btn btn-primario">Processar e enviar para Base</button>
        <span id="imp-status" role="status"></span>
      </div>
      <progress id="imp-progresso" value="0" max="100" hidden></progress>
    </div>
    <div id="imp-resumo"></div>`;
  const status = corpo.querySelector("#imp-status");
  const progresso = corpo.querySelector("#imp-progresso");
  corpo.querySelector("#imp-enviar").addEventListener("click", async (ev) => {
    const arquivos = [
      ...corpo.querySelector("#imp-pasta").files,
      ...corpo.querySelector("#imp-arquivos").files,
    ];
    if (!arquivos.length) { status.textContent = "Selecione a pasta ou os arquivos primeiro."; return; }
    ev.target.disabled = true;
    try {
      const carga = await processarArquivos(arquivos, (feito, total) => {
        progresso.hidden = false;
        progresso.value = total ? Math.round((feito / total) * 100) : 0;
        status.textContent = `Processando no navegador… ${fmtQuantidade(feito)}/${fmtQuantidade(total)} arquivo(s)`;
      });
      status.textContent = `Enviando para Base: ${fmtQuantidade(carga.rubricas.length)} rubrica(s), ${fmtQuantidade(carga.eventos.length)} evento(s)…`;
      const resultado = await enviarCarga(carga, (feito, total) => {
        progresso.value = total ? Math.round((feito / total) * 100) : 100;
        status.textContent = `Enviando para Base… ${fmtQuantidade(feito)}/${fmtQuantidade(total)} evento(s)`;
      });
      progresso.value = 100;
      status.innerHTML = `<span class="ok">Carga concluída.</span> Abra Conferência S-5001/S-5011 e CPFs_Match para conferir.`;
      corpo.querySelector("#imp-resumo").replaceChildren(tabela([{
        lote: resultado.lote_id, rubricas: resultado.rubricas,
        eventos_gravados: resultado.gravados, ignorados: carga.resumo.ignorados,
        alertas: resultado.alertas,
      }]));
    } catch (e) {
      status.innerHTML = `<span class="erro">Não carregou: ${e.message}</span>`;
    } finally { ev.target.disabled = false; }
  });
}

async function processarArquivos(arquivos, aoProgresso) {
  const eventos = [], rubricasCadastro = [];
  let ignorados = {};
  let feito = 0;
  for (const arquivo of arquivos) {
    const nome = arquivo.name.toLowerCase();
    const texto = await arquivo.text();
    if (nome.endsWith(".json")) {
      const dados = JSON.parse(texto);
      if (Array.isArray(dados)) rubricasCadastro.push(...rubricasDoCadastro(dados));
      else if (dados && dados.eventos && dados.rubricas) {
        const doEstado = eventosDoEstado(dados);
        eventos.push(...doEstado.eventos);
        rubricasCadastro.push(...doEstado.rubricas);
        ignorados = { ...ignorados, ...doEstado.ignorados };
      }
    } else if (nome.endsWith(".csv")) {
      rubricasCadastro.push(...rubricasDoCadastro(parseCsvCadastro(texto)));
    } else if (nome.endsWith(".xml") || texto.trimStart().startsWith("<")) {
      const ev = parseXml(texto);
      if (ev) eventos.push(ev);
    }
    feito++;
    if (feito % 200 === 0) { aoProgresso(feito, arquivos.length); await new Promise((r) => setTimeout(r)); }
  }
  aoProgresso(arquivos.length, arquivos.length);
  // Cadastro que já está no Supabase (ex.: seed das 470) também resolve a
  // analítica, mesmo reimportando só XMLs sem o arquivo do Cadastro_S1010.
  try {
    const r = await fetch("/api/modulo?nome=rubricas");
    if (r.ok) {
      const dados = await r.json();
      for (const rub of dados.linhas || []) rubricasCadastro.push(rub);
    }
  } catch { /* servidor resolve pelo cadastro do banco de qualquer forma */ }
  return montarCarga({ eventos, rubricasCadastro, ignorados });
}

async function enviarCarga(carga, aoProgresso) {
  const post = async (corpoReq) => {
    const r = await fetch("/api/importar", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpoReq),
    });
    const dados = await r.json().catch(() => ({}));
    if (r.status === 401) { mostrarLogin("Sessão expirada. Entre de novo."); throw new Error("sessão expirada"); }
    if (!r.ok) throw new Error(dados.erro || `HTTP ${r.status}`);
    return dados;
  };
  let resposta = await post({ lote: { qtd_arquivos: carga.resumo.arquivos }, rubricas: carga.rubricas, eventos: [] });
  const loteId = resposta.lote_id;
  let gravados = 0, enviados = 0;
  const enviarChunk = async (eventos) => {
    try {
      const r = await post({ lote_id: loteId, eventos });
      gravados += r.gravados || 0;
      enviados += eventos.length;
      aoProgresso(enviados, carga.eventos.length);
      return r;
    } catch (e) {
      // Worker estourou subrequests ou chunk pesado: divide ao meio e
      // retoma. Reenviar é seguro (protocolo é índice único/upsert).
      if (eventos.length > 1 && /subrequest|too many|413|502|503|504/i.test(e.message)) {
        const meio = Math.ceil(eventos.length / 2);
        await enviarChunk(eventos.slice(0, meio));
        return enviarChunk(eventos.slice(meio));
      }
      throw e;
    }
  };
  for (const chunk of dividirEventosImportacao(carga.eventos)) resposta = await enviarChunk(chunk);
  resposta = await post({
    lote_id: loteId, eventos: [], finalizar: true,
    alertas: carga.alertas, resumo: carga.resumo,
  });
  return { ...resposta, lote_id: loteId, rubricas: carga.rubricas.length, gravados };
}


// ---- Cadastro S-1010: busca, tabela e CRUD manual de triagem ----
function telaRubricas(linhas) {
  const frag = document.createDocumentFragment();
  const painel = document.createElement("div");
  painel.className = "painel";
  painel.innerHTML = `
    <h3>Nova rubrica ou corrigir existente</h3>
    <p class="mut">Mesmos campos da aba Cadastro_S1010 do Excel. Triagem manual
    prevalece sobre importação e seed. Na coluna <b>AÇÃO</b>: lápis edita,
    lupa consulta e lixeira exclui (com confirmação).</p>
    <form id="rub-form">
      <div class="form-grade">
        <label>ideTabRubr <input name="ide_tab_rubr" required placeholder="1"></label>
        <label>codRubr <input name="cod_rubr" required placeholder="1000"></label>
        <label>iniValid <input name="ini_valid" required placeholder="AAAA-MM" pattern="[0-9]{4}-[0-9]{2}"></label>
        <label>fimValid <input name="fim_valid" placeholder="AAAA-MM" pattern="[0-9]{4}-[0-9]{2}"></label>
        <label>Descrição <input name="descricao" placeholder="Nome da rubrica"></label>
        <label>natRubr <input name="nat_rubr" placeholder="1000"></label>
        <label>tpRubr <input name="tp_rubr" placeholder="1"></label>
        <label>codIncCP <input name="cod_inc_cp" placeholder="11"></label>
        <label>Triagem <select name="triagem">
          <option value="">— sem triagem —</option>
          <option>PRIORITARIA</option><option>CONDICIONAL</option>
          <option>EXCLUIR</option><option>REVISAR</option></select></label>
      </div>
      <div class="form-acoes">
        <button type="submit" class="btn btn-primario">Salvar rubrica</button>
        <button type="button" class="btn btn-fantasma" id="rub-limpar">Limpar</button>
        <span class="erro" role="alert"></span>
        <span class="ok" role="status"></span>
      </div>
    </form>`;
  const form = painel.querySelector("#rub-form");
  painel.querySelector("#rub-limpar").addEventListener("click", () => form.reset());
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const dados = Object.fromEntries(new FormData(form));
    const erro = form.querySelector(".erro"), ok = form.querySelector(".ok");
    erro.textContent = ""; ok.textContent = "";
    try {
      const r = await fetch("/api/modulo?nome=rubricas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rubrica: dados }),
      });
      const resp = await r.json().catch(() => ({}));
      if (r.status === 401) return mostrarLogin("Sessão expirada. Entre de novo.");
      if (!r.ok) throw new Error(resp.erro || r.status);
      ok.textContent = "Rubrica salva. Recarregando a lista…";
      abrir(MODULOS.find((m) => m.id === "rubricas"));
    } catch (e) { erro.textContent = `Não salvou: ${e.message}`; }
  });

  const barra = document.createElement("div");
  barra.className = "tabela-barra";
  barra.innerHTML = `<input class="busca" type="search" placeholder="Buscar rubrica (código, descrição, triagem…)">
    <span class="contagem" role="status"></span>`;
  barra.append(botaoIncluir("Incluir rubrica", () => {
    form.reset();
    painel.scrollIntoView({ behavior: "smooth", block: "start" });
    form.elements.ide_tab_rubr.focus();
  }));
  const area = document.createElement("div");
  const contagem = barra.querySelector(".contagem");
  const colunas = ["ide_tab_rubr", "cod_rubr", "ini_valid", "fim_valid", "descricao",
    "nat_rubr", "tp_rubr", "cod_inc_cp", "triagem", "triagem_manual"];
  let filtradasAtuais = linhas;
  barra.append(botoesExportar("rubricas-s1010", () => ({
    colunas, linhas: filtradasAtuais, aba: "Rubricas S-1010",
  })));
  const desenhar = (filtradas) => {
    filtradasAtuais = filtradas;
    const exibidas = filtradas.slice(0, 300);
    // Total do filtro = total do que está populado/exibido na tela agora.
    area.replaceChildren(tabela(exibidas, {
      colunas,
      vazio: linhas.length ? "Nenhuma rubrica bate com a busca." : "Sem rubricas ainda — importe o cadastro ou o seed das 470.",
      acoes: (linha) => [
        botaoIcone("editar", `Editar rubrica ${linha.cod_rubr}`, () => {
          for (const campo of colunas) {
            if (form.elements[campo]) form.elements[campo].value = linha[campo] ?? "";
          }
          painel.scrollIntoView({ behavior: "smooth", block: "start" });
          form.elements.descricao.focus();
        }),
        botaoIcone("consultar", `Consultar rubrica ${linha.cod_rubr}`, () => {
          consultar(`Rubrica ${linha.cod_rubr}`, colunas.map((c) => [
            rotulo(c),
            c === "triagem_manual" ? (linha[c] ? "sim" : "não") : (linha[c] ?? "—"),
          ]));
        }),
        botaoIcone("excluir", `Excluir rubrica ${linha.cod_rubr}`, async () => {
          if (!confirm(`Excluir a rubrica ${linha.cod_rubr} (${linha.descricao || "sem descrição"}, iniValid ${linha.ini_valid})?\n\nReimportar ou rodar o seed pode trazê-la de volta.`)) return;
          try {
            const r = await fetch("/api/modulo?nome=rubricas", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ acao: "excluir", rubrica: {
                ide_tab_rubr: linha.ide_tab_rubr, cod_rubr: linha.cod_rubr, ini_valid: linha.ini_valid,
              } }),
            });
            const resp = await r.json().catch(() => ({}));
            if (r.status === 401) return mostrarLogin("Sessão expirada. Entre de novo.");
            if (!r.ok) throw new Error(resp.erro || r.status);
            abrir(MODULOS.find((m) => m.id === "rubricas"));
          } catch (e) { alert(`Não excluiu: ${e.message}`); }
        }, true),
      ],
    }));
    contagem.textContent = `${fmtQuantidade(filtradas.length)} rubrica(s)`
      + (filtradas.length > exibidas.length ? ` · mostrando ${fmtQuantidade(exibidas.length)}, refine a busca` : "");
  };
  barra.querySelector(".busca").addEventListener("input", (ev) => {
    const q = ev.target.value.trim().toLowerCase();
    desenhar(q ? linhas.filter((l) => Object.values(l).join(" ").toLowerCase().includes(q)) : linhas);
  });
  desenhar(linhas);
  frag.append(painel, barra, area);
  corpo.replaceChildren(frag);
}

// ---- Usuários de login: listar, criar, desativar/reativar, papel ----
async function usuariosPost(corpoReq) {
  const r = await fetch("/api/usuarios", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpoReq),
  });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401) { mostrarLogin("Sessão expirada. Entre de novo."); throw new Error("sessão expirada"); }
  if (!r.ok) throw new Error(dados.erro || r.status);
  return dados;
}

function telaUsuarios(dados) {
  const usuarios = dados.usuarios || [];
  const frag = document.createDocumentFragment();
  if (dados.bootstrap) {
    const aviso = document.createElement("div");
    aviso.className = "aviso";
    aviso.innerHTML = `<b>Primeiro acesso:</b> ainda nenhum usuário está marcado como
      administrador, então quem está logado gerencia. Use o lápis na sua linha,
      marque-se <b>admin</b> e salve para travar esta tela só para administradores.`;
    frag.append(aviso);
  }
  const painel = document.createElement("div");
  painel.className = "painel";
  painel.innerHTML = `
    <h3 id="usu-titulo">Incluir usuário</h3>
    <p class="mut">A senha é definida por você e entregue ao operador fora do
    sistema; ela não fica registrada aqui. O usuário já nasce confirmado.
    Na coluna <b>AÇÃO</b>: lápis edita, lupa consulta e lixeira exclui
    definitivamente (com confirmação). Desativar só bloqueia o login.</p>
    <form id="usu-form">
      <input type="hidden" name="id">
      <div class="form-grade">
        <label>Nome <input name="nome" placeholder="Nome do operador"></label>
        <label>Email <input name="email" type="email" required placeholder="operador@empresa.com.br"></label>
        <label><span id="usu-senha-rotulo">Senha inicial</span>
          <input name="senha" type="password" required minlength="8" autocomplete="new-password">
          <span class="dica" id="usu-senha-dica">Mínimo de 8 caracteres</span></label>
        <label>Papel <select name="papel">
          <option value="operador">Operador</option>
          <option value="admin">Administrador</option></select></label>
      </div>
      <div class="form-acoes">
        <button type="submit" class="btn btn-primario" id="usu-salvar">Incluir usuário</button>
        <button type="button" class="btn btn-fantasma" id="usu-cancelar" hidden>Cancelar edição</button>
        <span class="erro" role="alert"></span>
        <span class="ok" role="status"></span>
      </div>
    </form>`;
  const form = painel.querySelector("#usu-form");
  const tituloForm = painel.querySelector("#usu-titulo");
  const btnSalvar = painel.querySelector("#usu-salvar");
  const btnCancelar = painel.querySelector("#usu-cancelar");
  const modoIncluir = () => {
    form.reset();
    form.elements.id.value = "";
    form.elements.email.disabled = false;
    form.elements.senha.required = true;
    painel.querySelector("#usu-senha-rotulo").textContent = "Senha inicial";
    painel.querySelector("#usu-senha-dica").textContent = "Mínimo de 8 caracteres";
    tituloForm.textContent = "Incluir usuário";
    btnSalvar.textContent = "Incluir usuário";
    btnCancelar.hidden = true;
  };
  const modoEditar = (u) => {
    form.reset();
    form.elements.id.value = u.id;
    form.elements.nome.value = u.nome || "";
    form.elements.email.value = u.email || "";
    form.elements.email.disabled = true; // email é o login, não muda aqui
    form.elements.papel.value = u.papel;
    form.elements.senha.required = false;
    painel.querySelector("#usu-senha-rotulo").textContent = "Nova senha (opcional)";
    painel.querySelector("#usu-senha-dica").textContent = "Deixe em branco para manter a atual";
    tituloForm.textContent = `Editar usuário ${u.email}`;
    btnSalvar.textContent = "Salvar alterações";
    btnCancelar.hidden = false;
    painel.scrollIntoView({ behavior: "smooth", block: "start" });
    form.elements.nome.focus();
  };
  btnCancelar.addEventListener("click", modoIncluir);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const id = form.elements.id.value;
    const dadosForm = {
      nome: form.elements.nome.value.trim(),
      papel: form.elements.papel.value,
      senha: form.elements.senha.value,
    };
    const erro = form.querySelector(".erro"), ok = form.querySelector(".ok");
    erro.textContent = ""; ok.textContent = "";
    try {
      if (id) {
        await usuariosPost({ acao: "editar", id, ...dadosForm });
        ok.textContent = "Usuário atualizado. Recarregando a lista…";
      } else {
        await usuariosPost({ acao: "criar", email: form.elements.email.value.trim(), ...dadosForm });
        ok.textContent = "Usuário incluído. Recarregando a lista…";
      }
      abrir(MODULOS.find((m) => m.id === "usuarios"));
    } catch (e) { erro.textContent = `Não salvou: ${e.message}`; }
  });
  frag.append(painel);

  const barra = document.createElement("div");
  barra.className = "tabela-barra";
  const contagem = document.createElement("span");
  contagem.className = "contagem";
  contagem.textContent = `${fmtQuantidade(usuarios.length)} usuário(s)`;
  barra.append(
    botoesExportar("usuarios-login", () => ({
      colunas: ["usuario", "email", "papel", "status", "ultimo_login", "criado_em"],
      linhas: usuarios.map((u) => ({
        usuario: u.nome || "", email: u.email || "", papel: u.papel,
        status: u.ativo ? "ativo" : "desativado",
        ultimo_login: u.ultimo_login || "", criado_em: u.criado_em || "",
      })),
      aba: "Usuários",
    })),
    botaoIncluir("Incluir usuário", () => {
      modoIncluir();
      painel.scrollIntoView({ behavior: "smooth", block: "start" });
      form.elements.nome.focus();
    }),
    contagem,
  );
  frag.append(barra);

  const area = document.createElement("div");
  const linhas = usuarios.map((u) => ({
    usuario: u.nome || "—",
    email: u.email || "—",
    papel: u.papel,
    status: u.ativo ? "ativo" : "desativado",
    ultimo_login: u.ultimo_login,
    criado_em: u.criado_em,
    _u: u,
  }));
  area.replaceChildren(tabela(linhas, {
    colunas: ["usuario", "email", "papel", "status", "ultimo_login", "criado_em"],
    vazio: "Nenhum usuário de login ainda. Use Incluir usuário.",
    acoes: (linha) => {
      const u = linha._u;
      const botoes = [
        botaoIcone("editar", `Editar usuário ${u.email}`, () => modoEditar(u)),
        botaoIcone("consultar", `Consultar usuário ${u.email}`, () => {
          consultar(`Usuário ${u.email}`, [
            ["Nome", u.nome || "—"],
            ["Email", u.email || "—"],
            ["Papel", u.papel],
            ["Status", u.ativo ? "ativo" : "desativado"],
            ["Email confirmado", u.confirmado ? "sim" : "não"],
            ["Último login", fmtData(u.ultimo_login)],
            ["Criado em", fmtData(u.criado_em)],
            ["É você", u.voce ? "sim" : "não"],
          ]);
        }),
      ];
      if (!u.voce) {
        botoes.push(botaoIcone("excluir", `Excluir usuário ${u.email}`, async () => {
          if (!confirm(`Excluir DEFINITIVAMENTE o usuário ${u.email}?\n\nIsso apaga o login na Base e não tem volta. Para só bloquear o acesso, use Desativar.`)) return;
          try {
            await usuariosPost({ acao: "excluir", id: u.id });
            abrir(MODULOS.find((m) => m.id === "usuarios"));
          } catch (e) { alert(`Não excluiu: ${e.message}`); }
        }, true));
        if (u.ativo) {
          botoes.push(botaoMini("Desativar", "btn-perigo", async () => {
            if (!confirm(`Desativar o login de ${u.email}? Ele não entra mais até reativar.`)) return;
            try { await usuariosPost({ acao: "desativar", id: u.id }); abrir(MODULOS.find((m) => m.id === "usuarios")); }
            catch (e) { alert(`Não desativou: ${e.message}`); }
          }));
        } else {
          botoes.push(botaoMini("Reativar", "btn-fantasma", async () => {
            try { await usuariosPost({ acao: "reativar", id: u.id }); abrir(MODULOS.find((m) => m.id === "usuarios")); }
            catch (e) { alert(`Não reativou: ${e.message}`); }
          }));
        }
      } else {
        const s = document.createElement("span");
        s.className = "selo ac";
        s.textContent = "você";
        botoes.push(s);
      }
      return botoes;
    },
  }));
  // Selos de papel/status mais legíveis que texto puro.
  area.querySelectorAll("tbody tr").forEach((tr, i) => {
    const u = usuarios[i];
    if (!u) return;
    tr.children[2].innerHTML = `<span class="selo ${u.papel === "admin" ? "ac" : ""}">${u.papel}</span>`;
    tr.children[3].innerHTML = `<span class="selo ${u.ativo ? "ok" : "erro"}">${u.ativo ? "ativo" : "desativado"}</span>`;
    tr.children[0].classList.add("txt");
    tr.children[1].classList.add("txt");
  });
  frag.append(area);
  corpo.replaceChildren(frag);
}

// ---- Dashboard Resumo_60_meses (só popula ao clicar; sem CPF) ----
function telaDashboard(d) {
  if (!d) { corpo.innerHTML = `<div class="painel estado">Sem dados do dashboard.</div>`; return; }
  const t = d.totais, j = d.janela;
  const moeda = (v) => v == null ? "aguardando validação" : "R$ " + fmt(v);
  const card = (rot, valor, nota, cls="") => `<article class="kpi ${cls}"><span>${rot}</span><strong>${valor}</strong><small>${nota}</small></article>`;
  const max = Math.max(1, ...d.meses.map(x => Math.max(x.potencial || 0, x.provado_match || 0)));
  const barras = d.meses.filter(x => x.tem_dados).map(x => `
    <div class="barra-linha"><span>${x.competencia}</span>
      <div class="barra-trilha"><i class="pot" style="width:${Math.max(1,(x.potencial||0)/max*100)}%"></i><i class="prov" style="width:${Math.max(1,(x.provado_match||0)/max*100)}%"></i></div>
      <b>${x.potencial == null ? "—" : fmt(x.potencial)}</b></div>`).join("") || `<p class="mut">Sem competências carregadas.</p>`;
  const cobertura = d.meses.map(x => `<i title="${x.competencia} · ${x.status}" class="${x.status === "CONFERIDO" ? "ok" : x.tem_dados ? "meio" : ""}"></i>`).join("");
  corpo.innerHTML = `
    ${d.migration_pendente ? `<div class="aviso">Migration 5 pendente: potencial ainda não calculado; os demais números vêm das views atuais.</div>` : ""}
    <div class="kpis">
      ${card("Crédito potencial", moeda(t.credito_potencial), "papel · base candidata × alíquota", "destaque")}
      ${card("Provado CPFs_Match", moeda(t.credito_provado_match), `${fmtQuantidade(t.cpfs_match)} CPF(s) no match de 1%`, "ok")}
      ${card("Crédito elegível", moeda(t.credito_elegivel), "validação jurídica + base excluível")}
      ${card("Comprovado líquido", moeda(t.comprovado_liquido), "pagamento − crédito já utilizado")}
      ${card("Honorário estimado", moeda(t.honorario_estimado), `${fmtQuantidade(t.percentual_honorarios)}% do comprovado líquido`)}
      ${card("Cobertura", `${fmtQuantidade(j.com_dados)}/${fmtQuantidade(j.meses)}`, `${j.inicio} a ${j.fim} · ${fmtQuantidade(j.conferidos)} conferida(s)`)}
    </div>
    <section class="painel"><h3>Cobertura dos 60 meses</h3><p class="mut">Cada quadradinho é uma competência mensal; 13º fica separado na tabela.</p><div class="cobertura">${cobertura}</div></section>
    <section class="painel"><h3>Potencial × provado por competência</h3><p class="mut"><span class="leg pot"></span> potencial &nbsp; <span class="leg prov"></span> provado no match</p>${barras}</section>
    <section class="painel"><h3>Leitura honesta</h3>${d.ressalvas.map(x=>`<p class="mut">• ${x}</p>`).join("")}</section>`;
  const linhas = [...d.meses, ...d.decimos].filter(x => x.tem_dados || x.tipo !== "MENSAL");
  corpo.append(tabelaComBusca(linhas, "dashboard", {
    aoClicarLinha: (linha) => abrirDetalhe("dashboard", linha),
  }));
}
