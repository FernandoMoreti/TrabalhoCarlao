import { randomUUID } from 'node:crypto';
import type { CobrancaRequest, GatewayPagamento, ResultadoCobranca } from '../domain/GatewayPagamento';

/** Gateway simulado: recusa cobranças ACIMA de R$ 1000 (limite de crédito fictício). */
export class GatewayPagamentoFake implements GatewayPagamento {
  static readonly LIMITE = 1000;
  readonly cobrancas: CobrancaRequest[] = [];

  async cobrar(cobranca: CobrancaRequest): Promise<ResultadoCobranca> {
    this.cobrancas.push(cobranca);
    const transacaoId = `fake-${randomUUID()}`;
    if (cobranca.valor > GatewayPagamentoFake.LIMITE) {
      return { aprovado: false, transacaoId, motivo: `valor acima do limite de R$ ${GatewayPagamentoFake.LIMITE}` };
    }
    return { aprovado: true, transacaoId };
  }
}
