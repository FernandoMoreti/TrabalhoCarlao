import amqp from 'amqplib';
import { RelogioSistema, type Relogio } from '../relogio';
import { validarPayload, type EnvelopeEvento, type PayloadDe } from './contratos';
import { criarEnvelope, type EventBus, type ManipuladorEvento } from './EventBus';
import type { NomeEvento } from './eventos';

type Conexao = Awaited<ReturnType<typeof amqp.connect>>;
type Canal = Awaited<ReturnType<Conexao['createChannel']>>;

/**
 * EventBus sobre RabbitMQ (adaptador OPCIONAL — fase 2 da evolução).
 *
 * Topologia:
 *   exchange "marketplace.eventos" (topic, durável)
 *     └─ routing key = nome do evento
 *   fila "<consumidor>.<evento>" (durável) por módulo consumidor
 *
 * Escalabilidade: várias instâncias do mesmo módulo consomem a MESMA fila
 * (competing consumers). Para absorver um pico de pagamentos, basta subir
 * mais workers de Pagamentos — a fila amortece a rajada (elasticidade).
 *
 * Confiabilidade: mensagens persistentes + ack manual. Como a entrega é
 * "pelo menos uma vez", os consumidores são IDEMPOTENTES (ADR-005).
 */
export class EventBusRabbitMQ implements EventBus {
  private readonly preparos: Promise<unknown>[] = [];
  private readonly emAndamento = new Set<Promise<void>>();

  private constructor(
    private readonly conexao: Conexao,
    private readonly canal: Canal,
    private readonly relogio: Relogio,
    private readonly exchange: string,
  ) {}

  static async conectar(
    url: string,
    opcoes: { relogio?: Relogio; exchange?: string; prefetch?: number } = {},
  ): Promise<EventBusRabbitMQ> {
    const exchange = opcoes.exchange ?? 'marketplace.eventos';
    const conexao = await amqp.connect(url);
    const canal = await conexao.createChannel();
    await canal.assertExchange(exchange, 'topic', { durable: true });
    await canal.prefetch(opcoes.prefetch ?? 10);
    return new EventBusRabbitMQ(conexao, canal, opcoes.relogio ?? new RelogioSistema(), exchange);
  }

  async publicar<N extends NomeEvento>(nome: N, payload: PayloadDe<N>): Promise<EnvelopeEvento<N>> {
    const envelope = criarEnvelope(nome, payload, this.relogio); // valida o contrato na origem
    this.canal.publish(this.exchange, nome, Buffer.from(JSON.stringify(envelope)), {
      persistent: true,
      contentType: 'application/json',
      messageId: envelope.id,
      type: nome,
      headers: { versao: envelope.versao },
    });
    return envelope;
  }

  assinar<N extends NomeEvento>(nome: N, consumidor: string, manipulador: ManipuladorEvento<N>): void {
    const fila = `${consumidor}.${nome}`;
    const preparo = (async () => {
      await this.canal.assertQueue(fila, { durable: true });
      await this.canal.bindQueue(fila, this.exchange, nome);
      await this.canal.consume(fila, (mensagem) => {
        if (!mensagem) return;
        const tarefa = (async () => {
          try {
            const envelope = JSON.parse(mensagem.content.toString('utf-8')) as EnvelopeEvento<N>;
            validarPayload(nome, envelope.payload); // defesa também no consumo
            await manipulador(envelope);
            this.canal.ack(mensagem);
          } catch (erro) {
            console.error(`[EventBusRabbitMQ] "${consumidor}" falhou em ${nome}:`, erro);
            // requeue=false → vai para a dead-letter queue, se configurada
            this.canal.nack(mensagem, false, false);
          }
        })();
        this.emAndamento.add(tarefa);
        void tarefa.finally(() => this.emAndamento.delete(tarefa));
      });
    })();
    this.preparos.push(preparo);
  }

  /** Aguarda a criação das filas e o término dos manipuladores em andamento NESTA instância. */
  async aguardarProcessamento(): Promise<void> {
    await Promise.all(this.preparos);
    while (this.emAndamento.size > 0) {
      await Promise.all([...this.emAndamento]);
    }
  }

  async fechar(): Promise<void> {
    await this.aguardarProcessamento();
    await this.canal.close();
    await this.conexao.close();
  }
}
