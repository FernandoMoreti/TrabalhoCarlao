/**
 * Modelo de LEITURA (estilo CQRS): projeções desnormalizadas, otimizadas para
 * consulta. Alimentadas por eventos; NUNCA leem tabelas de outros módulos.
 * Os dados duplicados (nome do produto, produtorId) são cópias históricas e
 * imutáveis do momento da venda — trade-off consciente (ver ARQUITETURA.md §9).
 */
export interface VendasPorProdutor {
  produtorId: string;
  totalVendido: number;
  quantidadePedidos: number;
  itensVendidos: number;
}

export interface ProdutoMaisVendido {
  produtoId: string;
  nomeProduto: string;
  unidade: string;
  quantidadeVendida: number;
  receita: number;
}

export interface ItemVendido {
  produtoId: string;
  produtorId: string;
  nomeProduto: string;
  unidade: string;
  quantidade: number;
  subtotal: number;
}

const arredondar = (v: number) => Math.round(v * 100) / 100;

export class ProjecaoVendas {
  private readonly porProdutor = new Map<string, VendasPorProdutor>();
  private readonly porProduto = new Map<string, ProdutoMaisVendido>();

  aplicarVenda(itens: readonly ItemVendido[]): void {
    const produtoresDoPedido = new Set<string>();
    for (const item of itens) {
      const vendas = this.porProdutor.get(item.produtorId) ?? {
        produtorId: item.produtorId,
        totalVendido: 0,
        quantidadePedidos: 0,
        itensVendidos: 0,
      };
      vendas.totalVendido = arredondar(vendas.totalVendido + item.subtotal);
      vendas.itensVendidos = arredondar(vendas.itensVendidos + item.quantidade);
      if (!produtoresDoPedido.has(item.produtorId)) {
        vendas.quantidadePedidos++;
        produtoresDoPedido.add(item.produtorId);
      }
      this.porProdutor.set(item.produtorId, vendas);

      const produto = this.porProduto.get(item.produtoId) ?? {
        produtoId: item.produtoId,
        nomeProduto: item.nomeProduto,
        unidade: item.unidade,
        quantidadeVendida: 0,
        receita: 0,
      };
      produto.quantidadeVendida = arredondar(produto.quantidadeVendida + item.quantidade);
      produto.receita = arredondar(produto.receita + item.subtotal);
      this.porProduto.set(item.produtoId, produto);
    }
  }

  vendasPorProdutor(): VendasPorProdutor[] {
    return [...this.porProdutor.values()].sort((a, b) => b.totalVendido - a.totalVendido);
  }

  produtosMaisVendidos(limite = 10): ProdutoMaisVendido[] {
    return [...this.porProduto.values()]
      .sort((a, b) => b.quantidadeVendida - a.quantidadeVendida || b.receita - a.receita)
      .slice(0, limite);
  }
}
