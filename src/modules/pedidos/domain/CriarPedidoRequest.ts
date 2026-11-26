import { z } from 'zod';
import { ErroValidacao } from '../../../shared/erros';

export enum MetodoPagamento {
  PIX = 'PIX',
  CARTAO = 'CARTAO',
  BOLETO = 'BOLETO',
}

const SchemaCriarPedido = z.object({
  compradorId: z.string().min(1),
  metodoPagamento: z.nativeEnum(MetodoPagamento),
  itens: z
    .array(
      z.object({
        produtoId: z.string().min(1, 'produtoId é obrigatório'),
        quantidade: z.number().positive('A quantidade deve ser maior que zero'),
      }),
    )
    .min(1, 'O pedido precisa de ao menos um item')
    .max(50, 'Máximo de 50 itens por pedido'),
});

export type DadosCriarPedido = z.input<typeof SchemaCriarPedido>;
export interface ItemSolicitado {
  produtoId: string;
  quantidade: number;
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * CONASCÊNCIA DE POSIÇÃO → NOME  (decisão: REDUZIDA)
 * ─────────────────────────────────────────────────────────────────────────────
 * Tipo:        Posição — estática, forte.
 * Antes:       criarPedido(compradorId, produtoId, quantidade, preco, metodo)
 *              Quem chama precisa conhecer a ORDEM dos parâmetros. Trocar
 *              `quantidade` e `preco` de lugar NÃO gera erro de compilação
 *              (ambos são number) e cria um bug silencioso.
 * Depois:      criarPedido(new CriarPedidoRequest({
 *                compradorId, metodoPagamento: MetodoPagamento.PIX,
 *                itens: [{ produtoId, quantidade }],
 *              }))
 * Decisão:     REDUZIDA de posição para NOME (campos nomeados).
 * Justificativa: a ordem deixa de importar; novos campos opcionais entram sem
 *              quebrar quem chama; a validação (Zod) acontece em UM lugar.
 *              Bônus de segurança: o PREÇO deixou de vir do cliente — é consultado
 *              no Catálogo, então ninguém compra queijo por R$ 0,01.
 */
export class CriarPedidoRequest {
  readonly compradorId: string;
  readonly metodoPagamento: MetodoPagamento;
  readonly itens: readonly ItemSolicitado[];

  constructor(dados: DadosCriarPedido) {
    const resultado = SchemaCriarPedido.safeParse(dados);
    if (!resultado.success) throw ErroValidacao.deZod(resultado.error, 'Pedido inválido');
    this.compradorId = resultado.data.compradorId;
    this.metodoPagamento = resultado.data.metodoPagamento;
    this.itens = Object.freeze(resultado.data.itens.map((i) => Object.freeze({ ...i })));
  }
}
