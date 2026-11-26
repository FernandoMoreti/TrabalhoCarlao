import { z } from 'zod';
import { ErroContratoEvento } from '../erros';
import { Eventos, type NomeEvento } from './eventos';

/**
 * Contratos (schemas Zod) dos eventos de domínio.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CONASCÊNCIA DE TIPO  (decisão: MANTIDA e EXPLICITADA)
 * ─────────────────────────────────────────────────────────────────────────────
 * Tipo:        Tipo — estática.
 * Onde:        os consumidores dependem do TIPO de cada campo. Ex.: `valorTotal`
 *              precisa ser número. Se Pedidos publicasse "R$ 184,00", o cálculo
 *              de repasse quebraria em Pagamentos — longe da origem do erro.
 * Decisão:     MANTIDA (é inerente a qualquer contrato), mas tornada EXPLÍCITA:
 *              cada evento tem um schema, e o EventBus REJEITA NA PUBLICAÇÃO
 *              qualquer payload fora do contrato.
 * Justificativa: o erro aparece no ponto de origem e nos testes, não em produção
 *              no consumidor. O campo `versao` do envelope permite evoluir o
 *              contrato de forma compatível (ex.: v2 com campo novo opcional).
 */

const id = z.string().min(1);
const dataIso = z.string().datetime();
const dinheiro = z.number().finite().nonnegative();

/** Item de pedido como trafega nos eventos (cópia imutável no momento da venda). */
const ItemPedidoEvento = z.object({
  produtoId: id,
  produtorId: id,
  nomeProduto: z.string().min(1),
  unidade: z.string().min(1),
  quantidade: z.number().positive(),
  precoUnitario: z.number().positive(),
  subtotal: z.number().positive(),
});

export const ContratosEventos = {
  [Eventos.ProdutorCadastrado]: z.object({
    produtorId: id,
    usuarioId: id,
    nome: z.string().min(1),
    municipio: z.string().min(1),
    uf: z.string().length(2),
  }),

  [Eventos.PedidoCriado]: z.object({
    pedidoId: id,
    compradorId: id,
    metodoPagamento: z.string().min(1),
    valorTotal: dinheiro.positive(),
    itens: z.array(ItemPedidoEvento).min(1),
    criadoEm: dataIso,
  }),

  [Eventos.PedidoPago]: z.object({
    pedidoId: id,
    compradorId: id,
    pagamentoId: id,
    valorTotal: dinheiro.positive(),
    itens: z.array(ItemPedidoEvento).min(1),
    pagoEm: dataIso,
  }),

  [Eventos.PedidoCancelado]: z.object({
    pedidoId: id,
    compradorId: id,
    motivo: z.string().min(1),
    canceladoEm: dataIso,
  }),

  [Eventos.PagamentoAprovado]: z.object({
    pedidoId: id,
    pagamentoId: id,
    valor: dinheiro.positive(),
    aprovadoEm: dataIso,
  }),

  [Eventos.PagamentoRecusado]: z.object({
    pedidoId: id,
    pagamentoId: id,
    valor: dinheiro.positive(),
    motivo: z.string().min(1),
    recusadoEm: dataIso,
  }),

  [Eventos.EntregaAgendada]: z.object({
    entregaId: id,
    pedidoId: id,
    compradorId: id,
    valorFrete: dinheiro,
    prazoDias: z.number().int().positive(),
    previsaoEntrega: dataIso,
    agendadaEm: dataIso,
  }),
} satisfies Record<NomeEvento, z.ZodTypeAny>;

/** Versão atual de cada contrato (vai no envelope). */
export const VERSOES_EVENTOS: Record<NomeEvento, number> = {
  ProdutorCadastrado: 1,
  PedidoCriado: 1,
  PedidoPago: 1,
  PedidoCancelado: 1,
  PagamentoAprovado: 1,
  PagamentoRecusado: 1,
  EntregaAgendada: 1,
};

/** Tipo do payload de um evento, derivado do schema (fonte única da verdade). */
export type PayloadDe<N extends NomeEvento> = z.infer<(typeof ContratosEventos)[N]>;

/**
 * Envelope padronizado de todo evento: id, nome, versao, ocorridoEm, payload.
 * Metadados OPCIONAIS de rastreamento (não fazem parte do contrato de negócio):
 *   - correlacaoId: liga todos os eventos de um mesmo fluxo (ex.: uma compra);
 *   - causadoPor:   id do evento que, ao ser processado, gerou este.
 * Como viajam no envelope, funcionam também entre processos (RabbitMQ).
 */
export interface EnvelopeEvento<N extends NomeEvento = NomeEvento> {
  id: string;
  nome: N;
  versao: number;
  ocorridoEm: string;
  payload: PayloadDe<N>;
  correlacaoId?: string;
  causadoPor?: string;
}

/** Valida um payload contra o contrato do evento. Lança ErroContratoEvento. */
export function validarPayload<N extends NomeEvento>(nome: N, payload: unknown): PayloadDe<N> {
  const contrato = ContratosEventos[nome] as z.ZodTypeAny | undefined;
  if (!contrato) {
    throw new ErroContratoEvento(`Evento desconhecido: "${String(nome)}"`);
  }
  const resultado = contrato.safeParse(payload);
  if (!resultado.success) {
    throw new ErroContratoEvento(
      `Evento "${nome}" fora do contrato`,
      resultado.error.issues.map((i) => ({ campo: i.path.join('.'), mensagem: i.message })),
    );
  }
  return resultado.data as PayloadDe<N>;
}
