/** Taxa de serviço da plataforma, descontada do repasse de cada produtor. */
export const TAXA_PLATAFORMA = 0.05;

export enum StatusPagamento {
  APROVADO = 'APROVADO',
  RECUSADO = 'RECUSADO',
}

export interface Repasse {
  produtorId: string;
  valorBruto: number;
  taxaPlataforma: number;
  valorLiquido: number;
}

export interface Pagamento {
  id: string;
  pedidoId: string;
  valor: number;
  metodo: string;
  status: StatusPagamento;
  transacaoGateway: string;
  motivoRecusa?: string;
  repasses: Repasse[];
  processadoEm: Date;
}

/**
 * Regra de repasse: agrupa os itens por produtor e desconta a taxa da plataforma.
 * Regra financeira pura (sem I/O) → fica no domínio de Pagamentos, não em Pedidos:
 * muda por motivos financeiros (taxas, impostos), não por motivos de pedido.
 */
export function calcularRepasses(
  itens: ReadonlyArray<{ produtorId: string; subtotal: number }>,
  taxa = TAXA_PLATAFORMA,
): Repasse[] {
  const brutoPorProdutor = new Map<string, number>();
  for (const item of itens) {
    brutoPorProdutor.set(item.produtorId, (brutoPorProdutor.get(item.produtorId) ?? 0) + item.subtotal);
  }
  return [...brutoPorProdutor].map(([produtorId, bruto]) => {
    const valorBruto = arredondar(bruto);
    const taxaPlataforma = arredondar(valorBruto * taxa);
    return { produtorId, valorBruto, taxaPlataforma, valorLiquido: arredondar(valorBruto - taxaPlataforma) };
  });
}

function arredondar(valor: number): number {
  return Math.round(valor * 100) / 100;
}
