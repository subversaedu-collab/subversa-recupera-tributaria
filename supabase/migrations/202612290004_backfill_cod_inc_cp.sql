-- Migration 4: backfill do codIncCP/rubrica resolvida nos itens já gravados.
--
-- Causa da soma_base_analitica zerada: o seed das 470 rubricas entrou direto
-- no banco, mas a reimportação foi só de XMLs. O parser no navegador só
-- conhecia as rubricas dos próprios XMLs (~103) e gravou cod_inc_cp nulo
-- nos demais itens; a view filtra cod_inc_cp em 11-14/21/22 e zerava.
-- O código já foi corrigido (front busca o cadastro do banco e o servidor
-- resolve pelo cadastro), mas os itens já gravados precisam deste backfill
-- para a analítica voltar sem reimportar tudo.
--
-- Resolução igual ao parser: vigente -> sem-data -> só-código -> férias-F.
-- Idempotente: atualiza todo item cuja resolução pelo cadastro difere do
-- gravado (nulo ou versão futura dos XMLs valendo antes da vigência);
-- rodar de novo não muda nada.

with resolvido as (
  select i.id,
         r.ide_tab_rubr as rubrica_ide_tab,
         r.cod_rubr     as rubrica_cod,
         r.ini_valid    as rubrica_ini_valid,
         lpad(trim(r.cod_inc_cp), 2, '0') as cod_inc_cp
  from itens_movimento i
  join lateral (
    select r.*
    from rubricas_s1010 r
    where r.cod_inc_cp is not null and trim(r.cod_inc_cp) <> ''
      and (
        -- exata (ide+cod) ou só-código
        r.cod_rubr = i.cod_rubr
        -- férias-F: item ...F casa com a rubrica base sem o F
        or (i.cod_rubr like '%F' and length(i.cod_rubr) > 1
            and r.cod_rubr = left(i.cod_rubr, length(i.cod_rubr) - 1)
            and r.ide_tab_rubr = i.ide_tab_rubr)
      )
    order by
      -- 1 exata vigente, 2 exata sem-data (ini <= comp), 3 exata qualquer,
      -- 4 só-código vigente/sem-data, 5 férias-F
      case
        when r.ide_tab_rubr = i.ide_tab_rubr and r.cod_rubr = i.cod_rubr
             and r.ini_valid <= i.competencia
             and (r.fim_valid is null or i.competencia <= r.fim_valid) then 1
        when r.ide_tab_rubr = i.ide_tab_rubr and r.cod_rubr = i.cod_rubr
             and r.ini_valid <= i.competencia then 2
        when r.ide_tab_rubr = i.ide_tab_rubr and r.cod_rubr = i.cod_rubr then 3
        when r.cod_rubr = i.cod_rubr then 4
        else 5
      end,
      -- dentro da faixa: versão mais recente até a competência;
      -- se nenhuma até lá, a primeira (ini_valid crescente via sinal)
      case when r.ini_valid <= i.competencia then 0 else 1 end,
      case when r.ini_valid <= i.competencia then r.ini_valid end desc,
      r.ini_valid asc
    limit 1
  ) r on true
)
update itens_movimento i
set cod_inc_cp       = r.cod_inc_cp,
    ini_valid_rubr   = r.rubrica_ini_valid,
    rubrica_ide_tab  = r.rubrica_ide_tab,
    rubrica_cod      = r.rubrica_cod,
    rubrica_ini_valid = r.rubrica_ini_valid
from resolvido r
where r.id = i.id;

-- Normaliza cod_inc_cp já gravado fora do padrão de 2 dígitos (ex.: '11 '
-- ou '1'), para o filtro da view não perder item válido.
update itens_movimento
set cod_inc_cp = lpad(trim(cod_inc_cp), 2, '0')
where cod_inc_cp is not null
  and trim(cod_inc_cp) ~ '^[0-9]{1,2}$'
  and cod_inc_cp <> lpad(trim(cod_inc_cp), 2, '0');

update rubricas_s1010
set cod_inc_cp = lpad(trim(cod_inc_cp), 2, '0')
where cod_inc_cp is not null
  and trim(cod_inc_cp) ~ '^[0-9]{1,2}$'
  and cod_inc_cp <> lpad(trim(cod_inc_cp), 2, '0');
