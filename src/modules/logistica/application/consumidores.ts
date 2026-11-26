import type { EventBus } from '../../../shared/events/EventBus';
import { Eventos } from '../../../shared/events/eventos';
import type { LogisticaService } from './LogisticaService';

const CONSUMIDOR = 'logistica';

export function registrarConsumidoresLogistica(eventBus: EventBus, servico: LogisticaService): void {
  eventBus.assinar(Eventos.PedidoPago, CONSUMIDOR, async (evento) => {
    await servico.agendarEntrega(evento.payload);
  });
}
