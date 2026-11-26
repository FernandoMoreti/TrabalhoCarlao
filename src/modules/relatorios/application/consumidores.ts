import type { EventBus } from '../../../shared/events/EventBus';
import { Eventos } from '../../../shared/events/eventos';
import type { RelatoriosService } from './RelatoriosService';

const CONSUMIDOR = 'relatorios';

export function registrarConsumidoresRelatorios(eventBus: EventBus, servico: RelatoriosService): void {
  eventBus.assinar(Eventos.PedidoPago, CONSUMIDOR, async (evento) => {
    await servico.aoPagarPedido(evento.payload);
  });
}
