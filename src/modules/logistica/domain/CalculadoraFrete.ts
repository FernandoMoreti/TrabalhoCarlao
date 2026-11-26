/**
 * Padrão STRATEGY: a regra de frete é uma estratégia intercambiável.
 * Nova regra por região/transportadora = nova classe; o serviço não muda.
 */
export interface SolicitacaoFrete {
  pedidoId: string;
  itens: ReadonlyArray<{ produtorId: string; quantidade: number }>;
}

export interface CotacaoFrete {
  valor: number;
  prazoDias: number;
}

export interface CalculadoraFrete {
  calcular(solicitacao: SolicitacaoFrete): CotacaoFrete;
}
