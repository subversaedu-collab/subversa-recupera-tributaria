-- Dashboard Resumo_60_meses: agregados por competência, sem CPF.
-- Potencial = base candidata (triagem PRIORITARIA/CONDICIONAL, codIncCP
-- 11-14, maternidade fora) x alíquota efetiva do S-5011 (fallback 21%).
-- Elegível/comprovado líquido do Excel dependem de validação jurídica,
-- base excluível, pagamento e crédito utilizado: não são inventados aqui.
drop view if exists vw_dashboard_resumo;
create view vw_dashboard_resumo as
with analitica as (
 select i.competencia,sum(i.valor_verba) soma_base_analitica,count(*) qtd_itens,count(distinct i.cpf_hash) qtd_cpfs
 from itens_movimento i join eventos_esocial e on e.id=i.evento_id and e.vigente
 where i.cod_inc_cp in ('11','12','13','14','21','22') group by i.competencia),
candidata as (
 select i.competencia,sum(i.valor_verba) base_candidata
 from itens_movimento i join eventos_esocial e on e.id=i.evento_id and e.vigente
 join rubricas_s1010 r on r.ide_tab_rubr=i.rubrica_ide_tab and r.cod_rubr=i.rubrica_cod and r.ini_valid=i.rubrica_ini_valid
 where r.triagem in ('PRIORITARIA','CONDICIONAL') and i.cod_inc_cp in ('11','12','13','14')
 group by i.competencia),
s5001 as (
 select b.competencia,sum(b.valor) soma_base_s5001
 from bases_s5001_tpvalor b join eventos_esocial e on e.id=b.evento_id and e.vigente
 where b.tp_valor between 11 and 14 group by b.competencia),
match as (
 select competencia,sum(credito_potencial_cpf) credito_provado_match,count(*) qtd_cpfs_match
 from vw_cpfs_match group by competencia),
fech as (
 select f.competencia,f.darf total_guia_darf,
  case when f.base_patronal>0 then (20+coalesce(f.aliq_rat,0)*coalesce(f.fap,0)+coalesce(f.terceiros,0)/f.base_patronal*100)/100 else 0.21 end aliquota
 from fechamentos_s5011 f join eventos_esocial e on e.id=f.evento_id and e.vigente where f.vigente),
comps as (select competencia from analitica union select competencia from s5001 union select competencia from fech union select competencia from match)
select c.competencia,coalesce(a.soma_base_analitica,0) soma_base_analitica,
 coalesce(s.soma_base_s5001,0) soma_base_s5001,coalesce(f.total_guia_darf,0) total_guia_darf,
 coalesce(cd.base_candidata,0) base_candidata,
 round(coalesce(cd.base_candidata,0)*coalesce(f.aliquota,0.21),2) credito_potencial,
 coalesce(m.credito_provado_match,0) credito_provado_match,coalesce(m.qtd_cpfs_match,0) qtd_cpfs_match,
 coalesce(a.qtd_itens,0) qtd_itens,coalesce(a.qtd_cpfs,0) qtd_cpfs
from comps c left join analitica a using(competencia) left join candidata cd using(competencia)
left join s5001 s using(competencia) left join fech f using(competencia) left join match m using(competencia);
revoke all on vw_dashboard_resumo from public,anon,authenticated;
grant select on vw_dashboard_resumo to service_role;
