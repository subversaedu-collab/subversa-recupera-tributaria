// Leitura de variáveis só no servidor. No Netlify Functions, o runtime
// expõe Netlify.env.get(); fora dele (Vercel/local/testes), process.env.
// Nunca retornar estes valores ao navegador — só booleanos de presença.
export function lerEnv(nome) {
  let valor;
  try {
    valor = globalThis.Netlify?.env?.get?.(nome);
  } catch {
    valor = undefined;
  }
  if (typeof valor !== "string" || !valor.trim()) {
    valor = process.env[nome];
  }
  return typeof valor === "string" && valor.trim() ? valor.trim() : undefined;
}

export function envConfigurada(nome) {
  return Boolean(lerEnv(nome));
}

export function diagnosticoEnv(nomes) {
  return Object.fromEntries(nomes.map((nome) => [nome, envConfigurada(nome)]));
}
