/**
 * Catálogo central de eventos de domínio.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CONASCÊNCIA DE NOME  (decisão: MANTIDA, porém CENTRALIZADA)
 * ─────────────────────────────────────────────────────────────────────────────
 * Tipo:        Nome — estática, a forma MAIS FRACA de conascência.
 * Onde:        quem publica "PedidoPago" (Pedidos) e quem escuta (Catálogo,
 *              Logística, Relatórios, Notificações) precisam concordar no nome.
 * Decisão:     MANTIDA. Toda integração exige algum acordo de nome; é inevitável.
 *              Para reduzir o risco, os nomes ficam em UM objeto `as const`:
 *              ninguém escreve a string "PedidoPago" à mão.
 * Justificativa: grau alto (até 5 consumidores), mas força mínima. Um erro de
 *              digitação vira erro de compilação, e renomear um evento é uma
 *              refatoração automática da IDE.
 */
export const Eventos = {
  ProdutorCadastrado: 'ProdutorCadastrado',
  PedidoCriado: 'PedidoCriado',
  PedidoPago: 'PedidoPago',
  PedidoCancelado: 'PedidoCancelado',
  PagamentoAprovado: 'PagamentoAprovado',
  PagamentoRecusado: 'PagamentoRecusado',
  EntregaAgendada: 'EntregaAgendada',
} as const;

export type NomeEvento = (typeof Eventos)[keyof typeof Eventos];

export const TODOS_OS_EVENTOS: readonly NomeEvento[] = Object.values(Eventos);
