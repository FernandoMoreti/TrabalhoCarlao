import type { CalculadoraFrete, CotacaoFrete, SolicitacaoFrete } from './CalculadoraFrete';

/** Frete regional: R$ 12,00 fixo + R$ 1,50 por unidade; prazo de 2 dias. */
export class CalculadoraFreteRegional implements CalculadoraFrete {
  static readonly VALOR_BASE = 12;
  static readonly VALOR_POR_UNIDADE = 1.5;
  static readonly PRAZO_DIAS = 2;

  calcular(solicitacao: SolicitacaoFrete): CotacaoFrete {
    const unidades = solicitacao.itens.reduce((soma, item) => soma + item.quantidade, 0);
    const valor = CalculadoraFreteRegional.VALOR_BASE + CalculadoraFreteRegional.VALOR_POR_UNIDADE * unidades;
    return { valor: Math.round(valor * 100) / 100, prazoDias: CalculadoraFreteRegional.PRAZO_DIAS };
  }
}
