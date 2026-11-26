import type { EventBus } from '../../../shared/events/EventBus';
import { Eventos } from '../../../shared/events/eventos';
import type { NotificacaoService } from './NotificacaoService';

const CONSUMIDOR = 'notificacoes';

/** Escuta 5 eventos. Os publicadores não sabem que Notificações existe. */
export function registrarConsumidoresNotificacoes(eventBus: EventBus, servico: NotificacaoService): void {
  eventBus.assinar(Eventos.ProdutorCadastrado, CONSUMIDOR, async (e) => {
    await servico.notificar(Eventos.ProdutorCadastrado, e.payload);
  });
  eventBus.assinar(Eventos.PedidoCriado, CONSUMIDOR, async (e) => {
    await servico.notificar(Eventos.PedidoCriado, e.payload);
  });
  eventBus.assinar(Eventos.PedidoPago, CONSUMIDOR, async (e) => {
    await servico.notificar(Eventos.PedidoPago, e.payload);
  });
  eventBus.assinar(Eventos.PedidoCancelado, CONSUMIDOR, async (e) => {
    await servico.notificar(Eventos.PedidoCancelado, e.payload);
  });
  eventBus.assinar(Eventos.EntregaAgendada, CONSUMIDOR, async (e) => {
    await servico.notificar(Eventos.EntregaAgendada, e.payload);
  });
}
