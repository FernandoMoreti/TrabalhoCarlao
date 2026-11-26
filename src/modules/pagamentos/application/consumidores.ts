import type { EventBus } from '../../../shared/events/EventBus';
import { Eventos } from '../../../shared/events/eventos';
import type { PagamentoService } from './PagamentoService';

const CONSUMIDOR = 'pagamentos';

/** Cobrança pode demorar: o pedido NÃO espera por ela (comunicação assíncrona). */
export function registrarConsumidoresPagamentos(eventBus: EventBus, servico: PagamentoService): void {
  eventBus.assinar(Eventos.PedidoCriado, CONSUMIDOR, async (evento) => {
    await servico.processarPedidoCriado(evento.payload);
  });
}
