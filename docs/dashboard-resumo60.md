# Dashboard · Resumo_60_meses

Mapeamento do Excel V111 (análise estática, sem macros):

- Janela: 60 competências mensais + 13º anual separado; no arquivo,
  2021-12 a 2026-11. Na web, termina na maior competência carregada.
- Potencial (Resumo J / Apuracao V): triagem PRIORITARIA/CONDICIONAL,
  base efetivamente tributada × (CPP + RAT ajustado). Na web, base
  candidata codIncCP 11–14 × alíquota efetiva S-5011 (fallback 21%).
  É potencial de papel, não crédito provado.
- Elegível (K/W): exige validação jurídica, evidência e base excluível.
- Comprovado líquido (L/X): exige validação documental, pagamento na
  janela de 60 meses, indébito e crédito já utilizado.
- Honorários: 18% somente sobre o comprovado líquido.
- Cobertura (I): linhas previstas/preenchidas e conciliações S-5001,
  S-5011, DCTFWeb/GFIP e pagamentos. Na web, presença + S-5001/DARF
  gera CONFERIDO/FALTA CONCILIAR/SEM DADOS; DCTFWeb e pagamentos ainda
  não têm fonte própria no banco.
- Provado CPFs_Match é camada separada: match de 1%, candidata × 21%,
  agregada sem expor CPF.

Migration 5 cria `vw_dashboard_resumo`. Sem ela, a tela usa as views
existentes e marca o potencial como pendente, sem inventar número.
