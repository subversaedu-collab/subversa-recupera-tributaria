// Leitura de variáveis só no servidor. No Netlify Functions, o runtime
// expõe Netlify.env.get(); fora dele (Vercel/local/testes), process.env.
// Nunca retornar estes valores ao navegador — só booleanos de presença.
let fonteCloudflare = null;
// Cloudflare Pages Functions: variáveis vêm em context.env (bindings),
// não em process.env. O adaptador registra a fonte antes do handler;
// os valores são os mesmos para todas as requisições do isolate.
export function definirEnvCloudflare(env) { fonteCloudflare = env || null; }

export function lerEnv(nome) {
  let valor = fonteCloudflare?.[nome];
  if (typeof valor === "string" && valor.trim()) return valor.trim();
  try {
    valor = globalThis.Netlify?.env?.get?.(nome);
  } catch {
    valor = undefined;
  }
  if (typeof valor !== "string" || !valor.trim()) {
    valor = typeof process !== "undefined" ? process.env?.[nome] : undefined;
  }
  return typeof valor === "string" && valor.trim() ? valor.trim() : undefined;
}

export function envConfigurada(nome) {
  return Boolean(lerEnv(nome));
}

export function diagnosticoEnv(nomes) {
  return Object.fromEntries(nomes.map((nome) => [nome, envConfigurada(nome)]));
}
