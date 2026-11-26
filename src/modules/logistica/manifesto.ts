import { Eventos } from '../../shared/events/eventos';

export const manifesto = {
  nome: 'logistica',
  responsabilidade: 'Cálculo de frete (Strategy) e agendamento de entregas.',
  dependeDe: [] as string[],
  publica: [Eventos.EntregaAgendada] as string[],
  escuta: [Eventos.PedidoPago] as string[],
};
