import { performance } from 'node:perf_hooks';
import { ErroContratoEvento } from '../erros';
import type { EnvelopeEvento, PayloadDe } from '../events/contratos';
import type { EventBus, ManipuladorEvento } from '../events/EventBus';
import type { NomeEvento } from '../events/eventos';
import { contextoAtual, executarNoContexto, novoIdCorrelacao } from './contexto';
import { EXPLICACOES_ETAPAS, EXPLICACOES_EVENTOS } from './explicacoes';
import type { Rastreador } from './Rastreador';

/**
 * Padrão DECORATOR sobre qualquer EventBus (em memória ou RabbitMQ).
 *
 * O Composition Root entrega a CADA módulo a sua própria "visão" do barramento,
 * etiquetada com o nome do módulo: `new EventBusRastreado(bus, rastreador, 'pedidos')`.
 * Assim o log sabe QUEM publicou e QUEM consumiu, sem que o módulo mude uma linha
 * — e sem que o EventBus real conheça o rastreador (responsabilidade única).
 */
export class EventBusRastreado implements EventBus {
  constructor(
    private readonly interno: EventBus,
    private readonly rastreador: Rastreador,
    private readonly modulo: string,
  ) {}

  async publicar<N extends NomeEvento>(nome: N, payload: PayloadDe<N>): Promise<EnvelopeEvento<N>> {
    // Publicação fora de qualquer fluxo (ex.: carga inicial) abre um fluxo novo.
    const contexto = contextoAtual() ?? { correlacaoId: novoIdCorrelacao(), modulo: this.modulo, profundidade: 0 };
    let envelope: EnvelopeEvento<N>;
    try {
      envelope = await executarNoContexto(contexto, () => this.interno.publicar(nome, payload));
    } catch (erro) {
      if (erro instanceof ErroContratoEvento) {
        this.rastreador.registrar({
          tipo: 'contrato-rejeitado',
          modulo: this.modulo,
          titulo: `${nome} REJEITADO na publicação: ${erro.message}`,
          explicacao: EXPLICACOES_ETAPAS.contrato,
          conceito: 'Conascência de tipo',
          detalhes: { payload, problemas: erro.detalhes },
          nivel: 'erro',
        });
      }
      throw erro;
    }

    const profundidade = contexto.profundidade;
    this.rastreador.memorizarProfundidade(envelope.id, profundidade);
    this.rastreador.registrar({
      tipo: 'evento-publicado',
      modulo: this.modulo,
      titulo: `publicou ${nome} v${envelope.versao}`,
      explicacao: EXPLICACOES_EVENTOS[nome],
      conceito: 'Broker',
      evento: { id: envelope.id, nome, versao: envelope.versao, causadoPor: envelope.causadoPor },
      consumidores: this.rastreador.consumidoresDe(nome),
      detalhes: envelope,
      correlacaoId: envelope.correlacaoId,
      profundidade,
    });
    return envelope;
  }

  assinar<N extends NomeEvento>(nome: N, consumidor: string, manipulador: ManipuladorEvento<N>): void {
    this.rastreador.registrarAssinatura(nome, consumidor);

    this.interno.assinar(nome, consumidor, (envelope) => {
      // O consumidor roda um nível abaixo de quem publicou (cascata causal).
      const contexto = {
        correlacaoId: envelope.correlacaoId ?? novoIdCorrelacao(),
        eventoAtual: { id: envelope.id, nome: envelope.nome },
        modulo: consumidor,
        profundidade: this.rastreador.profundidadeDe(envelope.id) + 1,
      };
      return executarNoContexto(contexto, async () => {
        const evento = { id: envelope.id, nome: envelope.nome, versao: envelope.versao, causadoPor: envelope.causadoPor };
        this.rastreador.registrar({
          tipo: 'evento-recebido',
          modulo: consumidor,
          titulo: `recebeu ${nome}`,
          explicacao: EXPLICACOES_ETAPAS.entrega,
          evento,
        });
        const inicio = performance.now();
        try {
          await manipulador(envelope);
          this.rastreador.registrar({
            tipo: 'evento-concluido',
            modulo: consumidor,
            titulo: `concluiu ${nome}`,
            evento,
            duracaoMs: performance.now() - inicio,
            nivel: 'sucesso',
          });
        } catch (erro) {
          this.rastreador.registrar({
            tipo: 'evento-falhou',
            modulo: consumidor,
            titulo: `FALHOU ao processar ${nome}: ${erro instanceof Error ? erro.message : String(erro)}`,
            explicacao: EXPLICACOES_ETAPAS.falha,
            conceito: 'Isolamento de falhas',
            evento,
            duracaoMs: performance.now() - inicio,
            nivel: 'erro',
          });
          throw erro; // o barramento real continua responsável por isolar/registrar a falha
        }
      });
    });
  }

  aguardarProcessamento(): Promise<void> {
    return this.interno.aguardarProcessamento();
  }

  fechar(): Promise<void> {
    return this.interno.fechar();
  }
}
