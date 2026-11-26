import type { EventBus } from '../../../shared/events/EventBus';
import { Eventos } from '../../../shared/events/eventos';
import type { CatalogoService } from './CatalogoService';

const CONSUMIDOR = 'catalogo';

/**
 * O Catálogo reage a eventos de Pedidos sem conhecer o módulo Pedidos:
 * depende apenas do NOME do evento (conascência de nome) e do CONTRATO (tipo).
 */
export function registrarConsumidoresCatalogo(eventBus: EventBus, servico: CatalogoService): void {
  eventBus.assinar(Eventos.PedidoPago, CONSUMIDOR, async (evento) => {
    await servico.confirmarReservasDoPedido(evento.payload.pedidoId);
  });

  eventBus.assinar(Eventos.PedidoCancelado, CONSUMIDOR, async (evento) => {
    await servico.liberarReservasDoPedido(evento.payload.pedidoId);
  });
}
