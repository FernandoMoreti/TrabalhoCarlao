import { Eventos } from '../../shared/events/eventos';

export const manifesto = {
  nome: 'relatorios',
  responsabilidade: 'Modelos de leitura (CQRS): vendas por produtor e produtos mais vendidos.',
  dependeDe: [] as string[],
  publica: [] as string[],
  escuta: [Eventos.PedidoPago] as string[],
};
