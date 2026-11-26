import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

/**
 * CONTEXTO DE RASTREAMENTO (correlação e causalidade).
 *
 * Cada requisição HTTP abre um contexto com um `correlacaoId`. O AsyncLocalStorage
 * do Node propaga esse contexto por todos os `await` e `setImmediate` — inclusive
 * para dentro dos consumidores de eventos. Assim, um único ID liga:
 *
 *   POST /pedidos → PedidoCriado → PagamentoAprovado → PedidoPago → EntregaAgendada
 *
 * sem que NENHUM módulo precise receber ou repassar esse ID manualmente
 * (o rastreamento é uma preocupação transversal, não regra de negócio).
 */
export interface ContextoRastreamento {
  /** Liga todas as etapas de um mesmo fluxo (requisição HTTP + eventos em cascata). */
  correlacaoId: string;
  /** Evento que está sendo processado agora (vira o `causadoPor` do próximo evento). */
  eventoAtual?: { id: string; nome: string };
  /** Módulo que está executando neste momento. */
  modulo?: string;
  /** Profundidade na cadeia causal (0 = requisição; 1 = consumidor do 1º evento...). */
  profundidade: number;
}

const armazenamento = new AsyncLocalStorage<ContextoRastreamento>();

export function contextoAtual(): ContextoRastreamento | undefined {
  return armazenamento.getStore();
}

export function executarNoContexto<T>(contexto: ContextoRastreamento, funcao: () => T): T {
  return armazenamento.run(contexto, funcao);
}

/** ID curto (8 caracteres) — fácil de ler em voz alta numa apresentação. */
export function novoIdCorrelacao(): string {
  return randomUUID().slice(0, 8);
}
