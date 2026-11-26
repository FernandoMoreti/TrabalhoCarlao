import { EventEmitter } from 'node:events';
import { RelogioSistema, type Relogio } from '../relogio';
import type { EnvelopeEvento, PayloadDe } from './contratos';
import { criarEnvelope, type EventBus, type FalhaConsumidor, type ManipuladorEvento } from './EventBus';
import type { NomeEvento } from './eventos';

/**
 * EventBus em memória (adaptador padrão), baseado em EventEmitter.
 *
 * Características que imitam um broker real:
 *  1. Entrega ASSÍNCRONA (setImmediate): quem publica não espera os consumidores.
 *     Isso preserva a semântica do RabbitMQ e evita que o fluxo "funcione por
 *     acaso" por causa de chamadas síncronas encadeadas.
 *  2. ISOLAMENTO DE FALHAS: a exceção de um consumidor é capturada e registrada;
 *     os demais consumidores e o publicador seguem normalmente
 *     (característica: disponibilidade).
 *  3. VALIDAÇÃO DE CONTRATO na publicação (conascência de tipo explicitada).
 *  4. aguardarProcessamento(): espera inclusive os eventos publicados em cascata
 *     pelos próprios consumidores (PedidoCriado → PagamentoAprovado → PedidoPago...).
 */
export class EventBusEmMemoria implements EventBus {
  private readonly emissor = new EventEmitter();
  private readonly pendentes = new Set<Promise<void>>();

  /** Histórico para inspeção em testes e na demonstração. */
  readonly publicados: EnvelopeEvento[] = [];
  readonly falhas: FalhaConsumidor[] = [];

  constructor(
    private readonly relogio: Relogio = new RelogioSistema(),
    private readonly registrarFalha: (falha: FalhaConsumidor) => void = (f) =>
      console.error(`[EventBus] consumidor "${f.consumidor}" falhou ao processar ${f.evento.nome}:`, f.erro),
  ) {
    this.emissor.setMaxListeners(100);
  }

  async publicar<N extends NomeEvento>(nome: N, payload: PayloadDe<N>): Promise<EnvelopeEvento<N>> {
    const envelope = criarEnvelope(nome, payload, this.relogio); // lança se fora do contrato
    this.publicados.push(envelope as EnvelopeEvento);
    this.emissor.emit(nome, envelope);
    return envelope;
  }

  assinar<N extends NomeEvento>(nome: N, consumidor: string, manipulador: ManipuladorEvento<N>): void {
    this.emissor.on(nome, (envelope: EnvelopeEvento<N>) => {
      const tarefa = new Promise<void>((resolver) => {
        setImmediate(async () => {
          try {
            await manipulador(envelope);
          } catch (erro) {
            const falha: FalhaConsumidor = { consumidor, evento: envelope as EnvelopeEvento, erro };
            this.falhas.push(falha);
            this.registrarFalha(falha);
          } finally {
            resolver();
          }
        });
      });
      this.pendentes.add(tarefa);
      void tarefa.then(() => this.pendentes.delete(tarefa));
    });
  }

  async aguardarProcessamento(): Promise<void> {
    while (this.pendentes.size > 0) {
      await Promise.all([...this.pendentes]);
    }
  }

  async fechar(): Promise<void> {
    await this.aguardarProcessamento();
    this.emissor.removeAllListeners();
  }
}
