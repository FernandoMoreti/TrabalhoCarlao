import type { Produto } from '../domain/Produto';

/**
 * Repositório do Catálogo (schema "catalogo").
 * Em produção (fase 2), as LEITURAS do catálogo passariam por um cache Redis,
 * pois é o caminho de maior volume (vitrine) — ver docs/ARQUITETURA.md.
 */
export interface ProdutoRepositorio {
  salvar(produto: Produto): Promise<void>;
  buscarPorId(id: string): Promise<Produto | null>;
  listar(filtro?: { categoria?: string; produtorId?: string }): Promise<Produto[]>;
  listarComReservaDoPedido(pedidoId: string): Promise<Produto[]>;
}

export class ProdutoRepositorioEmMemoria implements ProdutoRepositorio {
  private readonly porId = new Map<string, Produto>();

  async salvar(produto: Produto): Promise<void> {
    this.porId.set(produto.id, produto);
  }

  async buscarPorId(id: string): Promise<Produto | null> {
    return this.porId.get(id) ?? null;
  }

  async listar(filtro: { categoria?: string; produtorId?: string } = {}): Promise<Produto[]> {
    return [...this.porId.values()].filter(
      (p) =>
        (!filtro.categoria || p.categoria.toLowerCase() === filtro.categoria.toLowerCase()) &&
        (!filtro.produtorId || p.produtorId === filtro.produtorId),
    );
  }

  async listarComReservaDoPedido(pedidoId: string): Promise<Produto[]> {
    return [...this.porId.values()].filter((p) => p.possuiReserva(pedidoId));
  }
}
