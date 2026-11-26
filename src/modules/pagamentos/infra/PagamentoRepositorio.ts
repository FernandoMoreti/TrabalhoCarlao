import type { Pagamento } from '../domain/Pagamento';

/** Repositório do módulo Pagamentos (schema "pagamentos"). pedidoId é a chave de idempotência. */
export interface PagamentoRepositorio {
  salvar(pagamento: Pagamento): Promise<void>;
  buscarPorPedido(pedidoId: string): Promise<Pagamento | null>;
  listar(): Promise<Pagamento[]>;
}

export class PagamentoRepositorioEmMemoria implements PagamentoRepositorio {
  private readonly porPedido = new Map<string, Pagamento>();

  async salvar(pagamento: Pagamento): Promise<void> {
    this.porPedido.set(pagamento.pedidoId, pagamento);
  }

  async buscarPorPedido(pedidoId: string): Promise<Pagamento | null> {
    return this.porPedido.get(pedidoId) ?? null;
  }

  async listar(): Promise<Pagamento[]> {
    return [...this.porPedido.values()];
  }
}
