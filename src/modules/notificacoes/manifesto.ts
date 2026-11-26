import { Eventos } from '../../shared/events/eventos';

export const manifesto = {
  nome: 'notificacoes',
  responsabilidade: 'Modelos de mensagem e envio por canal (e-mail/SMS/WhatsApp).',
  dependeDe: [] as string[],
  publica: [] as string[],
  escuta: [
    Eventos.ProdutorCadastrado,
    Eventos.PedidoCriado,
    Eventos.PedidoPago,
    Eventos.PedidoCancelado,
    Eventos.EntregaAgendada,
  ] as string[],
};
