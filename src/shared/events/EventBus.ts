import { randomUUID } from 'node:crypto';
import { contextoAtual } from '../observabilidade/contexto';
import type { Relogio } from '../relogio';
import { VERSOES_EVENTOS, validarPayload, type EnvelopeEvento, type PayloadDe } from './contratos';
import type { NomeEvento } from './eventos';

/**
 * Barramento de eventos (topologia BROKER).
 *
 * É a PORTA de comunicação assíncrona entre módulos. Quem publica não sabe
 * quem consome (acoplamento eferente zero em relação aos consumidores).
 * Implementações:
 *   - EventBusEmMemoria  → padrão; protótipo e testes (sem Docker)
 *   - EventBusRabbitMQ   → produção (fase 2), filas duráveis por consumidor
 *
 * Trocar uma pela outra é decisão do Composition Root (src/app.ts):
 * nenhum módulo muda.
 */
export type ManipuladorEvento<N extends NomeEvento> = (evento: EnvelopeEvento<N>) => Promise<void> | void;

export interface EventBus {
  /** Valida o contrato (Zod) e publica. Rejeita se o payload estiver fora do contrato. */
  publicar<N extends NomeEvento>(nome: N, payload: PayloadDe<N>): Promise<EnvelopeEvento<N>>;

  /**
   * Registra um consumidor. `consumidor` identifica o módulo (vira o nome da
   * fila no RabbitMQ: cada módulo tem sua fila, e as instâncias competem por ela).
   */
  assinar<N extends NomeEvento>(nome: N, consumidor: string, manipulador: ManipuladorEvento<N>): void;

  /** Aguarda até que não haja mais eventos em processamento (útil em testes/demo). */
  aguardarProcessamento(): Promise<void>;

  fechar(): Promise<void>;
}

/** Falha isolada de um consumidor (não derruba o publicador nem os outros consumidores). */
export interface FalhaConsumidor {
  consumidor: string;
  evento: EnvelopeEvento;
  erro: unknown;
}

/** Monta o envelope padronizado, VALIDANDO o contrato na publicação. */
export function criarEnvelope<N extends NomeEvento>(nome: N, payload: unknown, relogio: Relogio): EnvelopeEvento<N> {
  const payloadValido = validarPayload(nome, payload);
  const contexto = contextoAtual(); // correlação herdada da requisição/evento em andamento
  return {
    id: randomUUID(),
    nome,
    versao: VERSOES_EVENTOS[nome],
    ocorridoEm: relogio.agora().toISOString(),
    payload: payloadValido,
    ...(contexto ? { correlacaoId: contexto.correlacaoId } : {}),
    ...(contexto?.eventoAtual ? { causadoPor: contexto.eventoAtual.id } : {}),
  };
}
