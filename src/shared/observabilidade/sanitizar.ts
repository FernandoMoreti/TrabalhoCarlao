/**
 * Prepara dados para LOG: copia o valor, converte datas e REDIGE segredos.
 * Senhas nunca aparecem; tokens aparecem só no início (o bastante para mostrar
 * que é um JWT com 3 partes, sem permitir reutilizá-lo).
 */
const CHAVES_SENHA = /senha|password|segredo|secret/i;
const CHAVES_TOKEN = /token|authorization/i;

export function sanitizar(valor: unknown, profundidade = 0): unknown {
  if (profundidade > 6) return '…';
  if (valor instanceof Date) return valor.toISOString();
  if (Array.isArray(valor)) return valor.map((item) => sanitizar(item, profundidade + 1));
  if (valor && typeof valor === 'object') {
    const copia: Record<string, unknown> = {};
    for (const [chave, item] of Object.entries(valor as Record<string, unknown>)) {
      if (CHAVES_SENHA.test(chave)) copia[chave] = '*** (redigido)';
      else if (CHAVES_TOKEN.test(chave) && typeof item === 'string') copia[chave] = `${item.slice(0, 16)}… (redigido)`;
      else copia[chave] = sanitizar(item, profundidade + 1);
    }
    return copia;
  }
  return valor;
}
