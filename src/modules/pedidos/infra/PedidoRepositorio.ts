import type { Pedido } from '../domain/Pedido';

/**
 * Repositório do módulo Pedidos (schema "pedidos").
 * Interface + implementação em memória (hoje) · PostgreSQL (amanhã).
 */
export interface PedidoRepositorio {
  salvar(pedido: Pedido): Promise<void>;
  buscarPorId(id: string): Promise<Pedido | null>;
}

export class PedidoRepositorioEmMemoria implements PedidoRepositorio {
  private readonly porId = new Map<string, Pedido>();

  async salvar(pedido: Pedido): Promise<void> {
    this.porId.set(pedido.id, pedido);
  }

  async buscarPorId(id: string): Promise<Pedido | null> {
    return this.porId.get(id) ?? null;
  }
}
