import type { EventBus } from '../../../shared/events/EventBus';
import { Eventos } from '../../../shared/events/eventos';
import type { PedidoService } from './PedidoService';

const CONSUMIDOR = 'pedidos';

/**
 * Pedidos reage ao RESULTADO de Pagamentos e Logística sem conhecê-los:
 * Pagamentos não altera o status do pedido diretamente, apenas publica um fato.
 */
export function registrarConsumidoresPedidos(eventBus: EventBus, servico: PedidoService): void {
  eventBus.assinar(Eventos.PagamentoAprovado, CONSUMIDOR, (evento) => servico.aoAprovarPagamento(evento.payload));
  eventBus.assinar(Eventos.PagamentoRecusado, CONSUMIDOR, (evento) => servico.aoRecusarPagamento(evento.payload));
  eventBus.assinar(Eventos.EntregaAgendada, CONSUMIDOR, (evento) => servico.aoAgendarEntrega(evento.payload));
}
