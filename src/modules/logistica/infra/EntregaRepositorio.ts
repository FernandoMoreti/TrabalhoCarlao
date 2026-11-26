import type { Entrega } from '../domain/Entrega';

/** Repositório do módulo Logística (schema "logistica"). */
export interface EntregaRepositorio {
  salvar(entrega: Entrega): Promise<void>;
  buscarPorPedido(pedidoId: string): Promise<Entrega | null>;
}

export class EntregaRepositorioEmMemoria implements EntregaRepositorio {
  private readonly porPedido = new Map<string, Entrega>();

  async salvar(entrega: Entrega): Promise<void> {
    this.porPedido.set(entrega.pedidoId, entrega);
  }

  async buscarPorPedido(pedidoId: string): Promise<Entrega | null> {
    return this.porPedido.get(pedidoId) ?? null;
  }
}
