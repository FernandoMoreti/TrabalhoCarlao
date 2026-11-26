import { Eventos } from '../../shared/events/eventos';

export const manifesto = {
  nome: 'pagamentos',
  responsabilidade: 'Cobrança no gateway, idempotência e repasse por produtor (taxa de 5%).',
  dependeDe: [] as string[],
  publica: [Eventos.PagamentoAprovado, Eventos.PagamentoRecusado] as string[],
  escuta: [Eventos.PedidoCriado] as string[],
};
