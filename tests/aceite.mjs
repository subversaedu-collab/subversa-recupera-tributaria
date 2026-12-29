// Teste de aceite da etapa 1: valores de referência do Excel conferido
// na DCTFWeb real. A importação da massa pelo front novo tem que bater aqui.
import assert from "node:assert/strict";

export const REFERENCIA = {
  "2026-06": {
    analitica: 1384245.92,
    s5001: 1341079.24,
    diferenca: 43166.68,
    darf: 345467.24,
  },
  "2026-10": { darf: 392883.84 },
};

const jun = REFERENCIA["2026-06"];
assert.equal(
  Math.round((jun.analitica - jun.s5001) * 100) / 100,
  jun.diferenca,
  "diferença 2026-06 = analítica - S-5001",
);
assert.ok(jun.darf > 0 && REFERENCIA["2026-10"].darf > 0);
console.log("aceite etapa 1: referência Excel/DCTFWeb consistente", REFERENCIA);
