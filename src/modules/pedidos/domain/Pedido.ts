import { ErroConflito } from '../../../shared/erros';
import type { MetodoPagamento } from './CriarPedidoRequest';
import { podeTransicionar, StatusPedido, TRANSICOES_PERMITIDAS } from './StatusPedido';

export class ErroTransicaoInvalida extends ErroConflito {
  readonly codigo: string = 'TRANSICAO_INVALIDA';

  constructor(de: StatusPedido, para: StatusPedido) {
    super(`Transição de status inválida: ${de} → ${para}`, {
      de,
      para,
      permitidas: TRANSICOES_PERMITIDAS[de],
    });
  }
}

/** Item com preço e produtor copiados do Catálogo NO MOMENTO DA VENDA (cópia imutável/histórica). */
export interface ItemPedido {
  produtoId: string;
  produtorId: string;
  nomeProduto: string;
  unidade: string;
  quantidade: number;
  precoUnitario: number;
  subtotal: number;
}

export interface MudancaStatus {
  status: StatusPedido;
  em: Date;
  observacao?: string;
}

/**
 * Agregado Pedido — ÚNICO lugar que altera o status de um pedido.
 * Coesão funcional: itens, total, máquina de estados e histórico tratam de uma
 * única coisa: o ciclo de vida do pedido. Nenhum outro módulo altera o status;
 * eles apenas publicam fatos (eventos) aos quais o Pedido reage.
 */
export class Pedido {
  private _status: StatusPedido = StatusPedido.AGUARDANDO_PAGAMENTO;
  private readonly _historico: MudancaStatus[] = [];
  private _pagamentoId?: string;
  private _entregaId?: string;
  private _motivoCancelamento?: string;

  constructor(
    readonly id: string,
    readonly compradorId: string,
    readonly metodoPagamento: MetodoPagamento,
    readonly itens: readonly ItemPedido[],
    readonly criadoEm: Date,
  ) {
    if (itens.length === 0) throw new ErroConflito('Pedido sem itens');
    this._historico.push({ status: this._status, em: criadoEm });
  }

  get status(): StatusPedido {
    return this._status;
  }
  get historico(): readonly MudancaStatus[] {
    return this._historico;
  }
  get pagamentoId(): string | undefined {
    return this._pagamentoId;
  }
  get entregaId(): string | undefined {
    return this._entregaId;
  }
  get motivoCancelamento(): string | undefined {
    return this._motivoCancelamento;
  }

  get valorTotal(): number {
    return arredondarDinheiro(this.itens.reduce((soma, item) => soma + item.subtotal, 0));
  }

  marcarComoPago(pagamentoId: string, agora: Date): void {
    this.transicionar(StatusPedido.PAGO, agora, `pagamento ${pagamentoId}`);
    this._pagamentoId = pagamentoId;
  }

  cancelar(motivo: string, agora: Date): void {
    this.transicionar(StatusPedido.CANCELADO, agora, motivo);
    this._motivoCancelamento = motivo;
  }

  marcarEmEntrega(entregaId: string, agora: Date): void {
    this.transicionar(StatusPedido.EM_ENTREGA, agora, `entrega ${entregaId}`);
    this._entregaId = entregaId;
  }

  marcarComoEntregue(agora: Date): void {
    this.transicionar(StatusPedido.ENTREGUE, agora);
  }

  pertenceA(usuarioId: string): boolean {
    return this.compradorId === usuarioId;
  }

  /** A ordem válida está na tabela TRANSICOES_PERMITIDAS (conascência de execução local). */
  private transicionar(para: StatusPedido, agora: Date, observacao?: string): void {
    if (!podeTransicionar(this._status, para)) {
      throw new ErroTransicaoInvalida(this._status, para);
    }
    this._status = para;
    this._historico.push({ status: para, em: agora, observacao });
  }

  paraVisao() {
    return {
      id: this.id,
      compradorId: this.compradorId,
      status: this._status,
      metodoPagamento: this.metodoPagamento,
      valorTotal: this.valorTotal,
      itens: this.itens,
      pagamentoId: this._pagamentoId,
      entregaId: this._entregaId,
      motivoCancelamento: this._motivoCancelamento,
      criadoEm: this.criadoEm.toISOString(),
      historico: this._historico.map((h) => ({ ...h, em: h.em.toISOString() })),
    };
  }
}

export function arredondarDinheiro(valor: number): number {
  return Math.round(valor * 100) / 100;
}
