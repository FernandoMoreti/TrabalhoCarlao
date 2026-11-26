import { Eventos } from '../../shared/events/eventos';

export const manifesto = {
  nome: 'pedidos',
  responsabilidade: 'Ciclo de vida do pedido: itens, total e máquina de estados.',
  // Porta síncrona CatalogoApi (consultarProduto, reservarItens).
  dependeDe: ['catalogo'] as string[],
  publica: [Eventos.PedidoCriado, Eventos.PedidoPago, Eventos.PedidoCancelado] as string[],
  escuta: [Eventos.PagamentoAprovado, Eventos.PagamentoRecusado, Eventos.EntregaAgendada] as string[],
};
