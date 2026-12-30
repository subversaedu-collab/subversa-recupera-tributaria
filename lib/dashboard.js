import { rest } from "./supabase.js";
const n=v=>Number(v||0), r2=v=>Math.round(v*100)/100;
export function janela60(fim){
 const [y,m]=fim.split('-').map(Number); const out=[];
 for(let i=59;i>=0;i--){const d=new Date(Date.UTC(y,m-1-i,1));out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`)}
 return out;
}
export function montarDashboard(linhas=[]){
 const mapa=new Map(linhas.map(x=>[x.competencia,x]));
 const comps=[...mapa.keys()].filter(c=>/^\d{4}-(0[1-9]|1[0-2])$/.test(c)).sort();
 const fim=comps.at(-1)||new Date().toISOString().slice(0,7);
 const meses=janela60(fim).map(c=>{const x=mapa.get(c)||{};const tem=!!mapa.get(c);
  return {competencia:c,tipo:'MENSAL',tem_dados:tem,
   analitica:n(x.soma_base_analitica),s5001:n(x.soma_base_s5001),darf:n(x.total_guia_darf),
   base_candidata:x.base_candidata==null?null:n(x.base_candidata),
   potencial:x.credito_potencial==null?null:n(x.credito_potencial),
   provado_match:n(x.credito_provado_match),cpfs_match:n(x.qtd_cpfs_match),
   itens:n(x.qtd_itens),cpfs:n(x.qtd_cpfs),
   status:!tem?'SEM DADOS':(n(x.soma_base_s5001)>0&&n(x.total_guia_darf)>0?'CONFERIDO':'FALTA CONCILIAR')};});
 const decimos=[...mapa.entries()].filter(([c])=>/-13$/.test(c)).map(([c,x])=>({competencia:c,tipo:'13º ANUAL',potencial:x.credito_potencial==null?null:n(x.credito_potencial),provado_match:n(x.credito_provado_match),analitica:n(x.soma_base_analitica),s5001:n(x.soma_base_s5001),darf:n(x.total_guia_darf)}));
 const soma=(a,k)=>r2(a.reduce((s,x)=>s+n(x[k]),0));
 const potencialDisponivel=meses.some(x=>x.potencial!=null);
 return {janela:{inicio:meses[0].competencia,fim,meses:60,com_dados:meses.filter(x=>x.tem_dados).length,conferidos:meses.filter(x=>x.status==='CONFERIDO').length},
  totais:{credito_potencial:potencialDisponivel?soma(meses,'potencial'):null,credito_elegivel:null,comprovado_liquido:null,credito_provado_match:soma(meses,'provado_match'),honorario_estimado:null,percentual_honorarios:18,base_analitica:soma(meses,'analitica'),base_s5001:soma(meses,'s5001'),darf:soma(meses,'darf'),cpfs_match:soma(meses,'cpfs_match')},
  meses,decimos,
  ressalvas:['Potencial é papel: base candidata × alíquota efetiva, antes da validação jurídica/documental.','Elegível e comprovado líquido aguardam validação jurídica, base excluível, pagamento e crédito já utilizado, como nas colunas I–X da Apuracao.','Provado aqui é o cruzamento CPFs_Match (1%), sem expor CPF.']};
}
export async function buscarDashboard(){
 try{return montarDashboard(await rest('vw_dashboard_resumo?select=*&order=competencia'))}
 catch(e){ // antes da migration 5: usa views existentes, sem inventar potencial
  const [conf,match]=await Promise.all([rest('vw_conferencia_s5011?select=*&order=competencia'),rest('vw_cpfs_match?select=competencia,credito_potencial_cpf&limit=10000')]);
  const mapa=new Map(conf.map(x=>[x.competencia,{...x}]));
  for(const x of match){const a=mapa.get(x.competencia)||{competencia:x.competencia};a.credito_provado_match=n(a.credito_provado_match)+n(x.credito_potencial_cpf);a.qtd_cpfs_match=n(a.qtd_cpfs_match)+1;mapa.set(x.competencia,a)}
  const d=montarDashboard([...mapa.values()]);d.migration_pendente=true;return d;
 }
}
