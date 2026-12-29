-- Etapa 1, fatia Importar XML: completa o fechamento S-5011 (14 colunas do
-- Excel), guarda a rubrica resolvida no item (vigente/sem-data/só-código/
-- férias-F) e ajusta as views. Rodar uma vez no SQL Editor depois da 001.
-- Idempotente: pode rodar de novo sem quebrar, inclusive depois de uma
-- tentativa parcial. As views são derrubadas e recriadas (CREATE OR REPLACE
-- não aceita renomear/reordenar colunas: erro 42P16); dados das tabelas
-- não são tocados.

alter table fechamentos_s5011 add column if not exists vr_sal_fam numeric(14,2);
alter table fechamentos_s5011 add column if not exists segurados_1082_1099 numeric(14,2);
alter table fechamentos_s5011 add column if not exists aliq_rat numeric(8,4);
alter table fechamentos_s5011 add column if not exists fap numeric(8,4);

alter table itens_movimento add column if not exists rubrica_ide_tab text;
alter table itens_movimento add column if not exists rubrica_cod text;
alter table itens_movimento add column if not exists rubrica_ini_valid text;

-- Derruba as views alteradas antes de recriar, sem CASCADE e sem tocar
-- nas tabelas. vw_cpfs_match e vw_conferencia_s5011 não dependem uma da
-- outra; a ordem abaixo é segura e repetível.
drop view if exists vw_cpfs_match;
drop view if exists vw_conferencia_s5011;

-- Conferência S-5011 nas 14 colunas do Excel, mesma sequência:
-- uma linha por competência com fechamento, último vigente vence.
create view vw_conferencia_s5011 as
with analitica as (
  select i.competencia, sum(i.valor_verba) as soma_base_analitica
  from itens_movimento i
  join eventos_esocial e on e.id = i.evento_id and e.vigente
  where i.cod_inc_cp in ('11','12','13','14','21','22')
  group by i.competencia
),
s5001 as (
  select b.competencia, sum(b.valor) as soma_base_s5001
  from bases_s5001_tpvalor b
  join eventos_esocial e on e.id = b.evento_id and e.vigente
  where b.tp_valor between 11 and 14
  group by b.competencia
)
select f.competencia,
       coalesce(a.soma_base_analitica, 0) as soma_base_analitica,
       coalesce(s.soma_base_s5001, 0) as soma_base_s5001,
       coalesce(a.soma_base_analitica, 0) - coalesce(s.soma_base_s5001, 0) as dif_analitica_x_s5001,
       f.base_patronal as base_patronal_s5011,
       coalesce(s.soma_base_s5001, 0) - coalesce(f.base_patronal, 0) as dif_s5001_x_s5011,
       f.aliq_rat,
       f.fap,
       f.patronal_total as patronal_total_s5011,
       f.rat_ajustado as rat_ajustado_s5011,
       f.terceiros as terceiros_s5011,
       case when f.base_patronal > 0 then
         round(20 + coalesce(f.aliq_rat, 0) * coalesce(f.fap, 0)
               + coalesce(f.terceiros, 0) / f.base_patronal * 100, 2)
       end as aliquota_efetiva_real,
       f.segurados_1082_1099,
       f.darf as total_guia_darf
from fechamentos_s5011 f
join eventos_esocial e on e.id = f.evento_id and e.vigente
left join analitica a on a.competencia = f.competencia
left join s5001 s on s.competencia = f.competencia
where f.vigente;

-- CPFs_Match: candidata casa pela rubrica resolvida (inclusive férias-F),
-- triagem PRIORITARIA/CONDICIONAL + codIncCP 11-14, maternidade fora,
-- match de 1% entre analítica e S-5001, crédito = candidata x 21%.
create view vw_cpfs_match as
with analitica as (
  select i.competencia, i.cpf_hash, max(i.cpf_mascarado) as cpf_mascarado,
         sum(i.valor_verba) as valor_verba,
         sum(i.valor_verba) filter
           (where i.cod_inc_cp in ('11','12','13','14','21','22'))
           as base_inss_analitica
  from itens_movimento i
  join eventos_esocial e on e.id = i.evento_id and e.vigente
  group by i.competencia, i.cpf_hash
),
s5001 as (
  select b.competencia, b.cpf_hash, sum(b.valor) as base_inss_s5001
  from bases_s5001_tpvalor b
  join eventos_esocial e on e.id = b.evento_id and e.vigente
  where b.tp_valor between 11 and 14
  group by b.competencia, b.cpf_hash
),
candidata as (
  select i.competencia, i.cpf_hash, sum(i.valor_verba) as base_candidata_credito
  from itens_movimento i
  join eventos_esocial e on e.id = i.evento_id and e.vigente
  join rubricas_s1010 r
    on r.ide_tab_rubr = i.rubrica_ide_tab and r.cod_rubr = i.rubrica_cod
   and r.ini_valid = i.rubrica_ini_valid
  where r.triagem in ('PRIORITARIA','CONDICIONAL')
    and i.cod_inc_cp in ('11','12','13','14')
  group by i.competencia, i.cpf_hash
)
select a.competencia, a.cpf_mascarado, a.valor_verba,
       a.base_inss_analitica as base_efetivamente_tributada,
       s.base_inss_s5001,
       a.base_inss_analitica - s.base_inss_s5001 as diferenca,
       c.base_candidata_credito,
       round(c.base_candidata_credito * 0.21, 2) as credito_potencial_cpf
from analitica a
join s5001 s on s.competencia = a.competencia and s.cpf_hash = a.cpf_hash
join candidata c on c.competencia = a.competencia and c.cpf_hash = a.cpf_hash
where c.base_candidata_credito > 0
  and s.base_inss_s5001 > 0
  and abs(a.base_inss_analitica - s.base_inss_s5001) <= s.base_inss_s5001 * 0.01;
