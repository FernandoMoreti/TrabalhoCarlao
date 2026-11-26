/**
 * ─────────────────────────────────────────────────────────────────────────────
 * CONASCÊNCIA DE SIGNIFICADO/CONVENÇÃO → NOME  (decisão: ELIMINADA)
 * ─────────────────────────────────────────────────────────────────────────────
 * Tipo:        Significado (Convenção) — estática, forte.
 * Antes:       o status seria um "número mágico" (1 = aguardando, 2 = pago,
 *              3 = enviado...). Todo código que lesse o status teria de conhecer
 *              a convenção:   if (pedido.status === 2) { ... }   // o que é 2?
 * Decisão:     ELIMINADA. Enum com valores autoexplicativos:
 *                             if (pedido.status === StatusPedido.PAGO) { ... }
 * Justificativa: o significado vira NOME (a forma mais fraca); o compilador aponta
 *              valores inválidos e o enum documenta todos os estados possíveis.
 */
export enum StatusPedido {
  AGUARDANDO_PAGAMENTO = 'AGUARDANDO_PAGAMENTO',
  PAGO = 'PAGO',
  EM_ENTREGA = 'EM_ENTREGA',
  ENTREGUE = 'ENTREGUE',
  CANCELADO = 'CANCELADO',
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * CONASCÊNCIA DE EXECUÇÃO  (decisão: REDUZIDA)
 * ─────────────────────────────────────────────────────────────────────────────
 * Tipo:        Execução (ordem) — dinâmica, forte.
 * Onde:        o pedido precisa passar pelos estados em ORDEM válida: não pode ir
 *              de AGUARDANDO_PAGAMENTO para EM_ENTREGA, nem ser pago depois de
 *              cancelado. Se essa ordem dependesse de vários módulos chamando
 *              métodos na sequência certa, haveria conascência de execução
 *              ENTRE módulos (forte e distante — o pior caso).
 * Decisão:     REDUZIDA de duas formas:
 *              1. a ordem válida está DECLARADA nesta tabela, e o agregado Pedido
 *                 rejeita qualquer transição fora dela (ErroTransicaoInvalida);
 *              2. a sequência entre módulos é conduzida por EVENTOS
 *                 (PedidoCriado → PagamentoAprovado → PedidoPago → EntregaAgendada):
 *                 cada módulo só reage ao evento anterior.
 * Justificativa: a conascência de execução que sobrou é LOCAL (dentro de Pedidos).
 *              Como os consumidores são idempotentes, reentregas da fila não
 *              quebram a ordem.
 */
export const TRANSICOES_PERMITIDAS: Readonly<Record<StatusPedido, readonly StatusPedido[]>> = {
  [StatusPedido.AGUARDANDO_PAGAMENTO]: [StatusPedido.PAGO, StatusPedido.CANCELADO],
  [StatusPedido.PAGO]: [StatusPedido.EM_ENTREGA, StatusPedido.CANCELADO],
  [StatusPedido.EM_ENTREGA]: [StatusPedido.ENTREGUE],
  [StatusPedido.ENTREGUE]: [],
  [StatusPedido.CANCELADO]: [],
};

export function podeTransicionar(de: StatusPedido, para: StatusPedido): boolean {
  return TRANSICOES_PERMITIDAS[de].includes(para);
}
