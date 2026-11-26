import { ProjecaoVendas } from '../domain/ProjecaoVendas';

/**
 * Armazena a projeção e o registro de pedidos já aplicados (idempotência).
 * Em produção: schema "relatorios" (ou um banco analítico/réplica de leitura).
 */
export interface RelatorioRepositorio {
  obterProjecao(): Promise<ProjecaoVendas>;
  /** Marca o pedido como processado. Retorna false se ele JÁ havia sido processado. */
  registrarPedidoProcessado(pedidoId: string): Promise<boolean>;
}

export class RelatorioRepositorioEmMemoria implements RelatorioRepositorio {
  private readonly projecao = new ProjecaoVendas();
  private readonly processados = new Set<string>();

  async obterProjecao(): Promise<ProjecaoVendas> {
    return this.projecao;
  }

  async registrarPedidoProcessado(pedidoId: string): Promise<boolean> {
    if (this.processados.has(pedidoId)) return false;
    this.processados.add(pedidoId);
    return true;
  }
}
