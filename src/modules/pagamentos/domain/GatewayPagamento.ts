/**
 * Porta para o gateway de pagamento externo (PIX/cartão/boleto).
 * Trocar Mercado Pago por PagSeguro = nova implementação + 1 linha no Composition Root.
 */
export interface CobrancaRequest {
  pedidoId: string;
  valor: number;
  metodo: string;
  /** Chave de idempotência enviada ao gateway (evita cobrança duplicada no fornecedor). */
  chaveIdempotencia: string;
}

export interface ResultadoCobranca {
  aprovado: boolean;
  transacaoId: string;
  motivo?: string;
}

export interface GatewayPagamento {
  cobrar(cobranca: CobrancaRequest): Promise<ResultadoCobranca>;
}
