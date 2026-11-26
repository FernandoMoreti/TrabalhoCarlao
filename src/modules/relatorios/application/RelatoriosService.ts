import type { PayloadDe } from '../../../shared/events/contratos';
import type { Eventos } from '../../../shared/events/eventos';
import { idCurto } from '../../../shared/observabilidade/formatacao';
import { DIARIO_SILENCIOSO, type Diario } from '../../../shared/observabilidade/Rastreador';
import type { ProdutoMaisVendido, VendasPorProdutor } from '../domain/ProjecaoVendas';
import type { RelatorioRepositorio } from '../infra/RelatorioRepositorio';

/**
 * Lado de LEITURA (CQRS). Consultas analíticas não disputam recursos com
 * a operação de vendas e podem ser escaladas/reescritas sem risco para Pedidos.
 */
export class RelatoriosService {
  constructor(
    private readonly repositorio: RelatorioRepositorio,
    private readonly diario: Diario = DIARIO_SILENCIOSO,
  ) {}

  /** Reação a PedidoPago. IDEMPOTENTE: o mesmo pedido nunca é contado duas vezes. */
  async aoPagarPedido(evento: PayloadDe<typeof Eventos.PedidoPago>): Promise<boolean> {
    if (!(await this.repositorio.registrarPedidoProcessado(evento.pedidoId))) {
      this.diario.registrar(`PedidoPago repetido para #${idCurto(evento.pedidoId)} → não é contado duas vezes`, {
        conceito: 'Idempotência',
        nivel: 'aviso',
      });
      return false;
    }
    const projecao = await this.repositorio.obterProjecao();
    projecao.aplicarVenda(evento.itens);
    this.diario.registrar(`Projeção de vendas atualizada com ${evento.itens.length} item(ns) do pedido #${idCurto(evento.pedidoId)}`, {
      conceito: 'CQRS',
      explicacao: 'Relatórios mantém o PRÓPRIO modelo de leitura, alimentado por eventos. Consultas analíticas não disputam recursos com as vendas.',
      detalhes: projecao.vendasPorProdutor().map((v) => ({ produtor: idCurto(v.produtorId), total: v.totalVendido, pedidos: v.quantidadePedidos })),
    });
    return true;
  }

  async vendasPorProdutor(): Promise<VendasPorProdutor[]> {
    return (await this.repositorio.obterProjecao()).vendasPorProdutor();
  }

  async produtosMaisVendidos(limite = 10): Promise<ProdutoMaisVendido[]> {
    return (await this.repositorio.obterProjecao()).produtosMaisVendidos(limite);
  }
}
