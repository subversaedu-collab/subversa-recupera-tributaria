import { rest } from "./_supabase.js";
import { exigirSessao, igualSeguro } from "./_auth.js";
import { lerEnv } from "./_env.js";

// Gravação de agregados processados no navegador. XML bruto nunca entra.
// Protocolo é o índice único: upsert sem duplicar e sem zerar a base antiga.
// Rota protegida pela sessão Supabase Auth e, além dela,
// pelo IMPORT_TOKEN no servidor — as duas portas, não uma ou outra.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erro: "POST" });
  if (!exigirSessao(req, res)) return;
  const importToken = lerEnv("IMPORT_TOKEN");
  if (!importToken || !igualSeguro(req.headers["x-import-token"], importToken)) {
    return res.status(401).json({ erro: "token de importação inválido" });
  }
  const { lote, rubricas = [], eventos = [] } = req.body || {};
  try {
    const [loteGravado] = await rest("lotes_importacao", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(lote || {}),
    });
    if (rubricas.length) {
      await rest("rubricas_s1010?on_conflict=ide_tab_rubr,cod_rubr,ini_valid", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify(rubricas),
      });
    }
    let novos = 0;
    for (const ev of eventos) {
      const { itens = [], bases = [], fechamento = null, ...evento } = ev;
      const [gravado] = await rest("eventos_esocial?on_conflict=tipo_evento,protocolo", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({ ...evento, lote_id: loteGravado.id }),
      });
      novos += 1;
      // Reprocessar substitui os filhos do evento, sem duplicar.
      await rest(`itens_movimento?evento_id=eq.${gravado.id}`, { method: "DELETE" });
      await rest(`bases_s5001_tpvalor?evento_id=eq.${gravado.id}`, { method: "DELETE" });
      if (itens.length) {
        await rest("itens_movimento", {
          method: "POST",
          body: JSON.stringify(itens.map((i) => ({ ...i, evento_id: gravado.id }))),
        });
      }
      if (bases.length) {
        await rest("bases_s5001_tpvalor", {
          method: "POST",
          body: JSON.stringify(bases.map((b) => ({ ...b, evento_id: gravado.id }))),
        });
      }
      if (fechamento) {
        // Último fechamento vence: desmarca o vigente anterior da competência.
        await rest(`fechamentos_s5011?competencia=eq.${fechamento.competencia}&vigente=is.true`, {
          method: "PATCH",
          body: JSON.stringify({ vigente: false }),
        });
        await rest("fechamentos_s5011", {
          method: "POST",
          body: JSON.stringify({ ...fechamento, evento_id: gravado.id, vigente: true }),
        });
      }
    }
    return res.status(200).json({ lote_id: loteGravado.id, eventos: novos });
  } catch (e) {
    return res.status(502).json({ erro: e.message });
  }
}
