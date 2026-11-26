import { randomUUID } from 'node:crypto';
import { ErroAcessoNegado, ErroNaoEncontrado } from '../../../shared/erros';
import type { PayloadDe } from '../../../shared/events/contratos';
import type { EventBus } from '../../../shared/events/EventBus';
import { Eventos } from '../../../shared/events/eventos';
import type { UsuarioAutenticado } from '../../../shared/http/seguranca';
import { Perfil } from '../../../shared/perfil';
import { idCurto, reais } from '../../../shared/observabilidade/formatacao';
import { DIARIO_SILENCIOSO, type Diario } from '../../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../../shared/relogio';
import type { CalculadoraFrete } from '../domain/CalculadoraFrete';
import { StatusEntrega, type Entrega } from '../domain/Entrega';
import type { EntregaRepositorio } from '../infra/EntregaRepositorio';

const UM_DIA_MS = 24 * 60 * 60 * 1000;

export class LogisticaService {
  private readonly emProcessamento = new Set<string>();

  constructor(
    private readonly repositorio: EntregaRepositorio,
    private readonly calculadora: CalculadoraFrete,
    private readonly eventBus: EventBus,
    private readonly relogio: Relogio,
    private readonly diario: Diario = DIARIO_SILENCIOSO,
  ) {}

  /** Reação a PedidoPago. IDEMPOTENTE: um pedido gera no máximo uma entrega. */
  async agendarEntrega(evento: PayloadDe<typeof Eventos.PedidoPago>): Promise<Entrega | null> {
    if (this.emProcessamento.has(evento.pedidoId)) return null;
    const existente = await this.repositorio.buscarPorPedido(evento.pedidoId);
    if (existente) {
      this.diario.registrar(`PedidoPago repetido para #${idCurto(evento.pedidoId)}: entrega já agendada → nada a fazer`, {
        conceito: 'Idempotência',
        nivel: 'aviso',
      });
      return existente;
    }

    this.emProcessamento.add(evento.pedidoId);
    try {
      const cotacao = this.calculadora.calcular({ pedidoId: evento.pedidoId, itens: evento.itens });
      const unidades = evento.itens.reduce((soma, item) => soma + item.quantidade, 0);
      this.diario.registrar(
        `Frete calculado pela estratégia ${this.calculadora.constructor.name}: ${reais(cotacao.valor)} para ${unidades} unidade(s), prazo ${cotacao.prazoDias} dia(s)`,
        {
          conceito: 'Strategy',
          explicacao: 'A regra de frete é uma estratégia injetada (interface CalculadoraFrete). Trocar de região/transportadora = nova classe; o LogisticaService não muda.',
        },
      );
      const agora = this.relogio.agora();
      const entrega: Entrega = {
        id: randomUUID(),
        pedidoId: evento.pedidoId,
        compradorId: evento.compradorId,
        valorFrete: cotacao.valor,
        prazoDias: cotacao.prazoDias,
        previsaoEntrega: new Date(agora.getTime() + cotacao.prazoDias * UM_DIA_MS),
        status: StatusEntrega.AGENDADA,
        agendadaEm: agora,
      };
      await this.repositorio.salvar(entrega);
      await this.eventBus.publicar(Eventos.EntregaAgendada, {
        entregaId: entrega.id,
        pedidoId: entrega.pedidoId,
        compradorId: entrega.compradorId,
        valorFrete: entrega.valorFrete,
        prazoDias: entrega.prazoDias,
        previsaoEntrega: entrega.previsaoEntrega.toISOString(),
        agendadaEm: agora.toISOString(),
      });
      return entrega;
    } finally {
      this.emProcessamento.delete(evento.pedidoId);
    }
  }

  async consultarPorPedido(pedidoId: string, solicitante?: UsuarioAutenticado): Promise<Entrega> {
    const entrega = await this.repositorio.buscarPorPedido(pedidoId);
    if (!entrega) throw new ErroNaoEncontrado('Entrega não encontrada para este pedido');
    if (solicitante && solicitante.perfil !== Perfil.ADMIN && solicitante.usuarioId !== entrega.compradorId) {
      throw new ErroAcessoNegado('Você só pode consultar entregas dos seus pedidos');
    }
    return entrega;
  }
}
