import { Eventos } from '../../shared/events/eventos';

export const manifesto = {
  nome: 'catalogo',
  responsabilidade: 'Produtos, preço, unidade, estoque e reservas de estoque com expiração.',
  // Porta síncrona ProdutoresApi.buscarPorUsuario (só produtor cadastrado anuncia).
  dependeDe: ['produtores'] as string[],
  publica: [] as string[],
  escuta: [Eventos.PedidoPago, Eventos.PedidoCancelado] as string[],
};
