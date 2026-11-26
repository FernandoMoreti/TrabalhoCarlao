import type { PayloadDe } from '../../../shared/events/contratos';
import { Eventos } from '../../../shared/events/eventos';
import type { Mensagem } from './CanalNotificacao';

export const EVENTOS_NOTIFICAVEIS = [
  Eventos.ProdutorCadastrado,
  Eventos.PedidoCriado,
  Eventos.PedidoPago,
  Eventos.PedidoCancelado,
  Eventos.EntregaAgendada,
] as const;
export type EventoNotificavel = (typeof EVENTOS_NOTIFICAVEIS)[number];

type ModeloMensagem<N extends EventoNotificavel> = (payload: PayloadDe<N>) => Mensagem;

const reais = (valor: number) => valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const curto = (id: string) => id.slice(0, 8);

/**
 * Modelos de mensagem POR EVENTO. Mudam por motivos de comunicação (texto, tom),
 * nunca por regra de negócio. Tipados pelo contrato do evento: se o contrato
 * mudar, o compilador aponta o modelo afetado (conascência de tipo explícita).
 */
export const MODELOS_MENSAGEM: { [N in EventoNotificavel]: ModeloMensagem<N> } = {
  [Eventos.ProdutorCadastrado]: (p) => ({
    destinatarioId: p.usuarioId,
    assunto: 'Bem-vindo ao Marketplace Rural!',
    texto: `Olá, ${p.nome}! Seu cadastro em ${p.municipio}/${p.uf} foi concluído. Já pode anunciar seus produtos.`,
  }),
  [Eventos.PedidoCriado]: (p) => ({
    destinatarioId: p.compradorId,
    assunto: 'Pedido recebido',
    texto: `Recebemos seu pedido ${curto(p.pedidoId)} de ${reais(p.valorTotal)}. Estamos processando o pagamento.`,
  }),
  [Eventos.PedidoPago]: (p) => ({
    destinatarioId: p.compradorId,
    assunto: 'Pagamento confirmado',
    texto: `O pagamento do pedido ${curto(p.pedidoId)} foi confirmado. Os produtores já estão separando seus itens.`,
  }),
  [Eventos.PedidoCancelado]: (p) => ({
    destinatarioId: p.compradorId,
    assunto: 'Pedido cancelado',
    texto: `Seu pedido ${curto(p.pedidoId)} foi cancelado. Motivo: ${p.motivo}.`,
  }),
  [Eventos.EntregaAgendada]: (p) => ({
    destinatarioId: p.compradorId,
    assunto: 'Entrega agendada',
    texto: `Entrega do pedido ${curto(p.pedidoId)} agendada: frete ${reais(p.valorFrete)}, prazo de ${p.prazoDias} dia(s).`,
  }),
};
