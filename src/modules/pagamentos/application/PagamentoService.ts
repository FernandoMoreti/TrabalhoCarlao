import { randomUUID } from 'node:crypto';
import { ErroNaoEncontrado } from '../../../shared/erros';
import type { PayloadDe } from '../../../shared/events/contratos';
import type { EventBus } from '../../../shared/events/EventBus';
import { Eventos } from '../../../shared/events/eventos';
import { idCurto, reais } from '../../../shared/observabilidade/formatacao';
import { DIARIO_SILENCIOSO, type Diario } from '../../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../../shared/relogio';
import type { GatewayPagamento } from '../domain/GatewayPagamento';
import { calcularRepasses, StatusPagamento, TAXA_PLATAFORMA, type Pagamento } from '../domain/Pagamento';
import type { PagamentoRepositorio } from '../infra/PagamentoRepositorio';

/**
 * Cobra no gateway e calcula o repasse por produtor.
 * NÃO altera o status do pedido: apenas publica PagamentoAprovado/PagamentoRecusado.
 *
 * IDEMPOTENTE por pedidoId (ADR-005): o broker entrega "pelo menos uma vez";
 * se PedidoCriado chegar duas vezes, o comprador NÃO é cobrado duas vezes.
 */
export class PagamentoService {
  /** Trava contra entregas concorrentes do mesmo evento (antes de o registro ser salvo). */
  private readonly emProcessamento = new Set<string>();

  constructor(
    private readonly repositorio: PagamentoRepositorio,
    private readonly gateway: GatewayPagamento,
    private readonly eventBus: EventBus,
    private readonly relogio: Relogio,
    private readonly diario: Diario = DIARIO_SILENCIOSO,
  ) {}

  async processarPedidoCriado(evento: PayloadDe<typeof Eventos.PedidoCriado>): Promise<Pagamento | null> {
    if (this.emProcessamento.has(evento.pedidoId)) {
      this.ignorarRepetido(evento.pedidoId, 'já está sendo cobrado agora');
      return null;
    }
    const existente = await this.repositorio.buscarPorPedido(evento.pedidoId);
    if (existente) {
      this.ignorarRepetido(evento.pedidoId, `já foi cobrado antes (${existente.status})`); // não cobra de novo
      return existente;
    }

    this.emProcessamento.add(evento.pedidoId);
    try {
      this.diario.registrar(
        `Cobrando ${reais(evento.valorTotal)} via ${evento.metodoPagamento} no gateway (chave de idempotência "pedido-${idCurto(evento.pedidoId)}…")`,
      );
      const resultado = await this.gateway.cobrar({
        pedidoId: evento.pedidoId,
        valor: evento.valorTotal,
        metodo: evento.metodoPagamento,
        chaveIdempotencia: `pedido-${evento.pedidoId}`,
      });

      const agora = this.relogio.agora();
      const pagamento: Pagamento = {
        id: randomUUID(),
        pedidoId: evento.pedidoId,
        valor: evento.valorTotal,
        metodo: evento.metodoPagamento,
        status: resultado.aprovado ? StatusPagamento.APROVADO : StatusPagamento.RECUSADO,
        transacaoGateway: resultado.transacaoId,
        motivoRecusa: resultado.aprovado ? undefined : (resultado.motivo ?? 'recusado pelo gateway'),
        repasses: resultado.aprovado ? calcularRepasses(evento.itens) : [],
        processadoEm: agora,
      };
      await this.repositorio.salvar(pagamento);

      if (pagamento.status === StatusPagamento.APROVADO) {
        this.diario.registrar(`Gateway APROVOU a cobrança (transação ${pagamento.transacaoGateway.slice(0, 13)}…)`, { nivel: 'sucesso' });
        this.diario.registrar(
          `Repasses calculados (taxa da plataforma ${TAXA_PLATAFORMA * 100}%): ${pagamento.repasses.length} produtor(es)`,
          {
            conceito: 'Coesão funcional',
            explicacao: 'A regra financeira de repasse vive em Pagamentos (calcularRepasses), não em Pedidos: ela muda por motivos financeiros, não por motivos de pedido.',
            detalhes: pagamento.repasses.map((r) => ({
              produtor: idCurto(r.produtorId),
              bruto: reais(r.valorBruto),
              taxa: reais(r.taxaPlataforma),
              liquido: reais(r.valorLiquido),
            })),
          },
        );
        await this.eventBus.publicar(Eventos.PagamentoAprovado, {
          pedidoId: pagamento.pedidoId,
          pagamentoId: pagamento.id,
          valor: pagamento.valor,
          aprovadoEm: agora.toISOString(),
        });
      } else {
        this.diario.registrar(`Gateway RECUSOU a cobrança: ${pagamento.motivoRecusa}`, { nivel: 'aviso' });
        await this.eventBus.publicar(Eventos.PagamentoRecusado, {
          pedidoId: pagamento.pedidoId,
          pagamentoId: pagamento.id,
          valor: pagamento.valor,
          motivo: pagamento.motivoRecusa!,
          recusadoEm: agora.toISOString(),
        });
      }
      return pagamento;
    } finally {
      this.emProcessamento.delete(evento.pedidoId);
    }
  }

  private ignorarRepetido(pedidoId: string, motivo: string): void {
    this.diario.registrar(`PedidoCriado repetido para #${idCurto(pedidoId)}: ${motivo} → o comprador NÃO é cobrado duas vezes`, {
      conceito: 'Idempotência',
      explicacao: 'O broker entrega "pelo menos uma vez". Por isso a cobrança é idempotente por pedidoId (ADR-005).',
      nivel: 'aviso',
    });
  }

  async consultarPorPedido(pedidoId: string): Promise<Pagamento> {
    const pagamento = await this.repositorio.buscarPorPedido(pedidoId);
    if (!pagamento) throw new ErroNaoEncontrado('Pagamento não encontrado para este pedido');
    return pagamento;
  }

  async listar(): Promise<Pagamento[]> {
    return this.repositorio.listar();
  }
}
