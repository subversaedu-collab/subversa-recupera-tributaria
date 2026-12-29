// Front etapa 1: dashboard limpo, módulos lazy (só busca ao clicar),
// como abrir as abas do Excel. Nenhuma chave do Supabase no navegador.
// Login Supabase Auth email/senha: o front só mostra o dashboard com sessão
// válida; quem guarda a porta é a API (cookie HttpOnly assinado), não esta tela.
import { eventosDoEstado, montarCarga, parseCsvCadastro, parseXml, rubricasDoCadastro } from "./parser.js";
const MODULOS = [
  { id: "importar", titulo: "Importar XML", desc: "Parser no navegador; só agregados vão ao banco", rota: null },
  { id: "rubricas", titulo: "Cadastro S-1010", desc: "Rubricas e triagem", rota: "/api/modulo?nome=rubricas" },
  { id: "conf5001", titulo: "Conferência S-5001", desc: "Analítica × totalizador por CPF", rota: "/api/modulo?nome=conf5001" },
  { id: "conf5011", titulo: "Conferência S-5011", desc: "Fechamento vigente e DARF", rota: "/api/modulo?nome=conf5011" },
  { id: "match", titulo: "CPFs_Match", desc: "Crédito provado, tolerância de 1%", rota: "/api/modulo?nome=match" },
  { id: "alertas", titulo: "Alertas", desc: "tpValor e rubricas desconhecidos", rota: "/api/modulo?nome=alertas" },
];

const dashboard = document.querySelector("#dashboard");
const secao = document.querySelector("#modulo");
const titulo = document.querySelector("#modulo-titulo");
const corpo = document.querySelector("#modulo-corpo");
const login = document.querySelector("#login");
const sair = document.querySelector("#sair");

function mostrarLogin(mensagem = "") {
  login.hidden = false;
  dashboard.hidden = true;
  secao.hidden = true;
  sair.hidden = true;
  document.querySelector("#login-erro").textContent = mensagem;
  document.querySelector("#login-email").focus();
}

function mostrarDashboard() {
  login.hidden = true;
  dashboard.hidden = false;
  secao.hidden = true;
  sair.hidden = false;
}

async function conferirSessao() {
  try {
    const r = await fetch("/api/login");
    const dados = await r.json();
    if (dados.autenticado) return mostrarDashboard();
    mostrarLogin(dados.configurado ? "" : "Autenticação ainda não configurada no painel de deploy (SUPABASE_URL, SUPABASE_ANON_KEY e SESSION_SECRET).");
  } catch {
    mostrarLogin("Não consegui falar com a API de login.");
  }
}

document.querySelector("#login-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const email = document.querySelector("#login-email").value.trim();
  const senha = document.querySelector("#login-senha").value;
  try {
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, senha }),
    });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(dados.erro || r.status);
    document.querySelector("#login-senha").value = "";
    mostrarDashboard();
  } catch (e) {
    mostrarLogin(e.message === "email ou senha inválidos" ? "Email ou senha inválidos." : `Não entrou: ${e.message}`);
  }
});

sair.addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" }).catch(() => {});
  mostrarLogin();
});

conferirSessao();

const fmt = (v) => typeof v === "number"
  ? v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : (v ?? "");

for (const m of MODULOS) {
  const b = document.createElement("button");
  b.className = "card";
  b.innerHTML = `<h3></h3><p></p>`;
  b.querySelector("h3").textContent = m.titulo;
  b.querySelector("p").textContent = m.desc;
  b.addEventListener("click", () => abrir(m));
  dashboard.append(b);
}

document.querySelector("#voltar").addEventListener("click", () => {
  secao.hidden = true;
  dashboard.hidden = false;
});

async function abrir(m) {
  dashboard.hidden = true;
  secao.hidden = false;
  titulo.textContent = m.titulo;
  corpo.textContent = "Carregando…";
  if (m.id === "importar") return telaImportar();
  try {
    const r = await fetch(m.rota);
    const dados = await r.json();
    if (r.status === 401) return mostrarLogin("Sessão expirada. Entre de novo.");
    if (!r.ok) throw new Error(dados.erro || r.status);
    if (m.id === "rubricas") return telaRubricas(dados.linhas || []);
    corpo.replaceChildren(tabela(dados.linhas || []));
  } catch (e) {
    corpo.innerHTML = `<p class="erro">Não populou: ${e.message}. Confira as variáveis do Supabase no painel de deploy (Netlify).</p>`;
  }
}

function tabela(linhas) {
  if (!linhas.length) {
    const p = document.createElement("p");
    p.textContent = "Sem registros ainda.";
    return p;
  }
  const cols = Object.keys(linhas[0]);
  const wrap = document.createElement("div");
  wrap.className = "wrap";
  const t = document.createElement("table");
  t.innerHTML = `<thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead>`;
  const tb = document.createElement("tbody");
  for (const linha of linhas.slice(0, 100)) {
    const tr = document.createElement("tr");
    for (const c of cols) {
      const td = document.createElement("td");
      td.textContent = fmt(linha[c]);
      tr.append(td);
    }
    tb.append(tr);
  }
  t.append(tb);
  wrap.append(t);
  return wrap;
}

// ---- Importar XML: parser no navegador, só agregados vão ao banco ----
// Aceita pasta/arquivos XML misturados, Cadastro_S1010 do Excel (JSON/CSV,
// massa padrão de 470 rubricas) e o estado processado do exercício local
// (estado-apurador-*.json). XML bruto e CPF completo nunca saem daqui.
function telaImportar() {
  corpo.innerHTML = `
    <p>Selecione a pasta ou os arquivos XML do eSocial. Pode misturar o
    <b>Cadastro_S1010 do Excel</b> (JSON/CSV, massa padrão das 470 rubricas)
    e/ou o <b>estado processado</b> do exercício local (JSON).
    Movimento só S-1200/S-2299/S-2399; S-1010, S-5001, S-5011 e S-3000
    aproveitados; o resto é ignorado com alerta, como no Excel.
    Reimportar não duplica: protocolo é o índice único.</p>
    <p><label>Pasta de XMLs <input id="imp-pasta" type="file" webkitdirectory multiple></label></p>
    <p><label>Arquivos soltos <input id="imp-arquivos" type="file" multiple accept=".xml,.json,.csv"></label></p>
    <p><button id="imp-enviar" type="button">Processar e carregar no Supabase</button></p>
    <progress id="imp-progresso" value="0" max="100" hidden></progress>
    <p id="imp-status" role="status"></p>
    <div id="imp-resumo"></div>`;
  const status = corpo.querySelector("#imp-status");
  const progresso = corpo.querySelector("#imp-progresso");
  corpo.querySelector("#imp-enviar").addEventListener("click", async () => {
    const arquivos = [
      ...corpo.querySelector("#imp-pasta").files,
      ...corpo.querySelector("#imp-arquivos").files,
    ];
    if (!arquivos.length) { status.textContent = "Selecione a pasta ou os arquivos primeiro."; return; }
    try {
      const carga = await processarArquivos(arquivos, (feito, total) => {
        progresso.hidden = false;
        progresso.value = total ? Math.round((feito / total) * 100) : 0;
        status.textContent = `Processando no navegador… ${feito}/${total} arquivo(s)`;
      });
      status.textContent = `Enviando agregados: ${carga.rubricas.length} rubrica(s), ${carga.eventos.length} evento(s)…`;
      const resultado = await enviarCarga(carga, (feito, total) => {
        progresso.value = total ? Math.round((feito / total) * 100) : 100;
        status.textContent = `Carregando no Supabase… ${feito}/${total} evento(s)`;
      });
      progresso.value = 100;
      status.textContent = "Carga concluída. Abra Conferência S-5001/S-5011 e CPFs_Match para conferir.";
      corpo.querySelector("#imp-resumo").replaceChildren(tabela([{
        lote: resultado.lote_id, rubricas: resultado.rubricas,
        eventos_gravados: resultado.gravados, ignorados: carga.resumo.ignorados,
        alertas: resultado.alertas,
      }]));
    } catch (e) {
      status.innerHTML = `<span class="erro">Não carregou: ${e.message}</span>`;
    }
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
  const CHUNK = 200;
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
  let gravados = 0;
  for (let i = 0; i < carga.eventos.length; i += CHUNK) {
    resposta = await post({ lote_id: loteId, eventos: carga.eventos.slice(i, i + CHUNK) });
    gravados += resposta.gravados || 0;
    aoProgresso(Math.min(i + CHUNK, carga.eventos.length), carga.eventos.length);
  }
  resposta = await post({
    lote_id: loteId, eventos: [], finalizar: true,
    alertas: carga.alertas, resumo: carga.resumo,
  });
  return { ...resposta, lote_id: loteId, rubricas: carga.rubricas.length, gravados };
}

// ---- Cadastro S-1010: tabela + CRUD manual de triagem ----
function telaRubricas(linhas) {
  const form = document.createElement("form");
  form.innerHTML = `
    <p>Triagem manual prevalece sobre importação e seed. Para corrigir uma
    rubrica, preencha a chave e salve; para nova, idem.</p>
    <label>ideTabRubr <input name="ide_tab_rubr" required size="4"></label>
    <label>codRubr <input name="cod_rubr" required size="12"></label>
    <label>iniValid <input name="ini_valid" required placeholder="AAAA-MM" size="8"></label>
    <label>Descrição <input name="descricao" size="28"></label>
    <label>codIncCP <input name="cod_inc_cp" size="4"></label>
    <label>Triagem <select name="triagem">
      <option value="">—</option><option>PRIORITARIA</option><option>CONDICIONAL</option>
      <option>EXCLUIR</option><option>REVISAR</option></select></label>
    <button type="submit">Salvar rubrica</button>
    <span class="erro" role="alert"></span>`;
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const dados = Object.fromEntries(new FormData(form));
    try {
      const r = await fetch("/api/modulo?nome=rubricas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rubrica: dados }),
      });
      const resp = await r.json().catch(() => ({}));
      if (r.status === 401) return mostrarLogin("Sessão expirada. Entre de novo.");
      if (!r.ok) throw new Error(resp.erro || r.status);
      abrir(MODULOS.find((m) => m.id === "rubricas"));
    } catch (e) { form.querySelector(".erro").textContent = `Não salvou: ${e.message}`; }
  });
  corpo.replaceChildren(form, tabela(linhas));
}
