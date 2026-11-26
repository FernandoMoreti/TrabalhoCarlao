import { ErroConflito, ErroValidacao } from '../../../shared/erros';
import { ErroEstoqueInsuficiente, ErroReservaExpirada } from './errosCatalogo';
import { UNIDADES_FRACIONAVEIS, UnidadeMedida } from './UnidadeMedida';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * CONASCÊNCIA TEMPORAL  (decisão: MANTIDA e CONTROLADA)
 * ─────────────────────────────────────────────────────────────────────────────
 * Tipo:        Temporal — dinâmica (só aparece em execução).
 * Onde:        ao criar o pedido o estoque é RESERVADO, e o pagamento precisa ser
 *              confirmado em até 15 minutos. Existe dependência de TEMPO entre
 *              Catálogo e Pagamentos: se a aprovação chegar depois do prazo,
 *              a reserva já expirou.
 * Decisão:     MANTIDA (é inerente ao negócio) e CONTROLADA:
 *              1. a reserva guarda `expiraEm`;
 *              2. `estoqueDisponivel(agora)` simplesmente IGNORA reservas vencidas —
 *                 o estoque "volta sozinho", sem job externo e sem depender de
 *                 Pagamentos lembrar de liberar;
 *              3. o "agora" vem SEMPRE de fora (Relogio injetado no serviço), nunca
 *                 de `new Date()` aqui dentro → comportamento testável (RelogioFixo).
 * Justificativa: o prazo é configurável em um único ponto (PRAZO_RESERVA_MINUTOS).
 *              Risco remanescente (trade-off aceito): pagamento aprovado após a
 *              expiração precisa de compensação — ver confirmarReserva().
 */
export const PRAZO_RESERVA_MINUTOS = 15;

export interface Reserva {
  pedidoId: string;
  quantidade: number;
  criadaEm: Date;
  expiraEm: Date;
}

export interface DadosProduto {
  id: string;
  produtorId: string;
  nome: string;
  categoria: string;
  unidade: UnidadeMedida;
  preco: number;
  estoque: number;
}

/**
 * Agregado Produto: produto + estoque + reservas.
 *
 * COESÃO FUNCIONAL / LCOM baixo: todos os métodos operam sobre os mesmos
 * atributos (estoque e reservas). A regra "disponível = estoque − reservas
 * válidas" existe em UM só lugar. Não existe reserva sem produto, nem venda
 * sem checar estoque — por isso estoque não virou um módulo separado.
 */
export class Produto {
  readonly id: string;
  readonly produtorId: string;
  readonly nome: string;
  readonly categoria: string;
  readonly unidade: UnidadeMedida;
  private _preco: number;
  private _estoque: number;
  private readonly reservas = new Map<string, Reserva>();

  constructor(dados: DadosProduto) {
    if (dados.preco <= 0) throw new ErroValidacao('O preço deve ser maior que zero');
    if (dados.estoque < 0) throw new ErroValidacao('O estoque não pode ser negativo');
    this.id = dados.id;
    this.produtorId = dados.produtorId;
    this.nome = dados.nome;
    this.categoria = dados.categoria;
    this.unidade = dados.unidade;
    this._preco = dados.preco;
    this._estoque = dados.estoque;
    this.validarQuantidade(dados.estoque, true);
  }

  get preco(): number {
    return this._preco;
  }

  /** Estoque físico (inclui o que está reservado). */
  get estoque(): number {
    return this._estoque;
  }

  /** Disponível para venda AGORA: estoque menos reservas ainda válidas. */
  estoqueDisponivel(agora: Date): number {
    let reservado = 0;
    for (const reserva of this.reservas.values()) {
      if (reserva.expiraEm.getTime() > agora.getTime()) reservado += reserva.quantidade;
    }
    return arredondarQuantidade(this._estoque - reservado);
  }

  quantidadeReservada(agora: Date): number {
    return arredondarQuantidade(this._estoque - this.estoqueDisponivel(agora));
  }

  possuiReserva(pedidoId: string): boolean {
    return this.reservas.has(pedidoId);
  }

  /** Verifica (sem alterar nada) se é possível reservar. Base do "tudo-ou-nada". */
  verificarDisponibilidade(quantidade: number, agora: Date): void {
    this.validarQuantidade(quantidade);
    const disponivel = this.estoqueDisponivel(agora);
    if (quantidade > disponivel) {
      throw new ErroEstoqueInsuficiente(this.nome, quantidade, disponivel, this.id);
    }
  }

  reservar(pedidoId: string, quantidade: number, agora: Date): Reserva {
    if (this.reservas.has(pedidoId)) {
      throw new ErroConflito(`Já existe reserva de "${this.nome}" para o pedido ${pedidoId}`);
    }
    this.removerReservasExpiradas(agora);
    this.verificarDisponibilidade(quantidade, agora);
    const reserva: Reserva = {
      pedidoId,
      quantidade,
      criadaEm: agora,
      expiraEm: new Date(agora.getTime() + PRAZO_RESERVA_MINUTOS * 60_000),
    };
    this.reservas.set(pedidoId, reserva);
    return reserva;
  }

  /**
   * Pedido pago: a reserva vira baixa definitiva de estoque.
   * Idempotente: se não há reserva (já confirmada ou liberada), retorna false.
   */
  confirmarReserva(pedidoId: string, agora: Date): boolean {
    const reserva = this.reservas.get(pedidoId);
    if (!reserva) return false;

    const expirou = reserva.expiraEm.getTime() <= agora.getTime();
    if (expirou) {
      // Pagamento chegou depois do prazo. Só baixa se ainda houver estoque livre;
      // caso contrário, é necessária COMPENSAÇÃO (estorno) — evolução futura.
      this.reservas.delete(pedidoId);
      if (this.estoqueDisponivel(agora) < reserva.quantidade) {
        throw new ErroReservaExpirada(
          `Reserva de "${this.nome}" do pedido ${pedidoId} expirou e não há estoque para honrá-la`,
        );
      }
    }
    this.reservas.delete(pedidoId);
    this._estoque = arredondarQuantidade(this._estoque - reserva.quantidade);
    return true;
  }

  /** Pedido cancelado: devolve a reserva. Idempotente. */
  liberarReserva(pedidoId: string): boolean {
    return this.reservas.delete(pedidoId);
  }

  removerReservasExpiradas(agora: Date): void {
    for (const [pedidoId, reserva] of this.reservas) {
      if (reserva.expiraEm.getTime() <= agora.getTime()) this.reservas.delete(pedidoId);
    }
  }

  private validarQuantidade(quantidade: number, permitirZero = false): void {
    if (!Number.isFinite(quantidade) || quantidade < 0 || (!permitirZero && quantidade === 0)) {
      throw new ErroValidacao(`Quantidade inválida para "${this.nome}": ${quantidade}`);
    }
    if (!UNIDADES_FRACIONAVEIS.has(this.unidade) && !Number.isInteger(quantidade)) {
      throw new ErroValidacao(`"${this.nome}" é vendido por ${this.unidade}; a quantidade deve ser inteira`);
    }
  }
}

function arredondarQuantidade(valor: number): number {
  return Math.round(valor * 1000) / 1000;
}
