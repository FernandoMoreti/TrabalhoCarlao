/**
 * PORTA CatalogoApi — a ÚNICA dependência síncrona de Pedidos.
 *
 * Definida aqui, pelo CONSUMIDOR (Pedidos), com apenas o que ele precisa
 * (Interface Segregation). O Composition Root a implementa sobre o
 * CatalogoService. Quando o Catálogo virar microsserviço, basta outra
 * implementação (cliente REST + circuit breaker) — Pedidos não muda.
 *
 * Por que síncrona? O comprador precisa saber NA HORA se o pedido foi aceito,
 * com o preço atual e o estoque reservado (trade-off: acoplamento temporal).
 */
export interface ProdutoCatalogo {
  produtoId: string;
  produtorId: string;
  nome: string;
  unidade: string;
  preco: number;
  estoqueDisponivel: number;
}

export interface CatalogoApi {
  consultarProduto(produtoId: string): Promise<ProdutoCatalogo | null>;
  /** Tudo-ou-nada; reserva expira em 15 min. Lança erro se faltar estoque. */
  reservarItens(pedidoId: string, itens: ReadonlyArray<{ produtoId: string; quantidade: number }>): Promise<void>;
}
