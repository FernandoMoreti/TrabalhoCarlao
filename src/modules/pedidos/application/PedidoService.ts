import { randomUUID } from 'node:crypto';
import { ErroAcessoNegado, ErroNaoEncontrado } from '../../../shared/erros';
import type { PayloadDe } from '../../../shared/events/contratos';
import type { EventBus } from '../../../shared/events/EventBus';
import { Eventos } from '../../../shared/events/eventos';
import type { UsuarioAutenticado } from '../../../shared/http/seguranca';
import { Perfil } from '../../../shared/perfil';
import { idCurto, reais } from '../../../shared/observabilidade/formatacao';
import { DIARIO_SILENCIOSO, type Diario } from '../../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../../shared/relogio';
import type { CriarPedidoRequest } from '../domain/CriarPedidoRequest';
import { arredondarDinheiro, Pedido, type ItemPedido } from '../domain/Pedido';
import { StatusPedido } from '../domain/StatusPedido';
import type { PedidoRepositorio } from '../infra/PedidoRepositorio';
import type { CatalogoApi } from './portas';

/**
 * Orquestra os casos de uso do pedido e publica eventos.
 * NÃO cobra, NÃO calcula frete, NÃO envia mensagens: só registra fatos
 * (PedidoCriado, PedidoPago, PedidoCancelado) e reage a fatos de outros módulos.
 */
export class PedidoService {
  constructor(
    private readonly repositorio: PedidoRepositorio,
    private readonly catalogo: CatalogoApi,
    private readonly eventBus: EventBus,
    private readonly relogio: Relogio,
    private readonly diario: Diario = DIARIO_SILENCIOSO,
  ) {}

  /** Recebe um DTO com campos NOMEADOS (conascência de nome), nunca parâmetros posicionais. */
  async criarPedido(requisicao: CriarPedidoRequest): Promise<Pedido> {
    const pedidoId = randomUUID();

    // 1. Consulta SÍNCRONA ao Catálogo (porta): preço vem do servidor, não do cliente.
    const itens: ItemPedido[] = [];
    for (const solicitado of requisicao.itens) {
      const produto = await this.catalogo.consultarProduto(solicitado.produtoId);
      if (!produto) throw new ErroNaoEncontrado(`Produto ${solicitado.produtoId} não encontrado`);
      itens.push({
        produtoId: produto.produtoId,
        produtorId: produto.produtorId,
        nomeProduto: produto.nome,
        unidade: produto.unidade,
        quantidade: solicitado.quantidade,
        precoUnitario: produto.preco,
        subtotal: arredondarDinheiro(produto.preco * solicitado.quantidade),
      });
    }

    this.diario.registrar(
      `Preços obtidos do Catálogo (servidor), não do cliente: ${itens.length} item(ns), total ${reais(arredondarDinheiro(itens.reduce((s, i) => s + i.subtotal, 0)))}`,
      {
        conceito: 'Conascência de posição → nome',
        explicacao: 'O caso de uso recebeu um CriarPedidoRequest com campos NOMEADOS (compradorId, metodoPagamento, itens), validado por Zod — nunca parâmetros posicionais.',
        detalhes: itens.map((i) => `${i.quantidade} ${i.unidade} ${i.nomeProduto} × ${reais(i.precoUnitario)} = ${reais(i.subtotal)}`),
      },
    );

    // 2. Reserva tudo-ou-nada (expira em 15 min). Lança se faltar estoque → nada é salvo.
    await this.catalogo.reservarItens(pedidoId, requisicao.itens);

    // 3. Salva em AGUARDANDO_PAGAMENTO e publica o fato. O comprador recebe 201 já;
    //    o pagamento acontece de forma assíncrona (consistência eventual).
    const pedido = new Pedido(pedidoId, requisicao.compradorId, requisicao.metodoPagamento, itens, this.relogio.agora());
    await this.repositorio.salvar(pedido);
    this.diario.registrar(`Pedido #${idCurto(pedido.id)} salvo em ${pedido.status} · total ${reais(pedido.valorTotal)} · ${pedido.metodoPagamento}`, {
      conceito: 'Agregado',
      nivel: 'sucesso',
    });
    await this.eventBus.publicar(Eventos.PedidoCriado, {
      pedidoId: pedido.id,
      compradorId: pedido.compradorId,
      metodoPagamento: pedido.metodoPagamento,
      valorTotal: pedido.valorTotal,
      itens: [...pedido.itens],
      criadoEm: pedido.criadoEm.toISOString(),
    });
    return pedido;
  }

  /** Consulta com autorização: só o dono do pedido ou um ADMIN. */
  async consultar(pedidoId: string, solicitante: UsuarioAutenticado): Promise<Pedido> {
    const pedido = await this.obter(pedidoId);
    if (!pedido.pertenceA(solicitante.usuarioId) && solicitante.perfil !== Perfil.ADMIN) {
      throw new ErroAcessoNegado('Você só pode consultar os seus próprios pedidos');
    }
    return pedido;
  }

  async obter(pedidoId: string): Promise<Pedido> {
    const pedido = await this.repositorio.buscarPorId(pedidoId);
    if (!pedido) throw new ErroNaoEncontrado('Pedido não encontrado');
    return pedido;
  }

  // ── Reações a eventos (idempotentes: reentregas da fila são ignoradas) ──────────

  async aoAprovarPagamento(evento: PayloadDe<typeof Eventos.PagamentoAprovado>): Promise<void> {
    const pedido = await this.obter(evento.pedidoId);
    if (pedido.status !== StatusPedido.AGUARDANDO_PAGAMENTO) {
      this.ignorarRepetido(pedido.id, pedido.status); // já processado
      return;
    }

    pedido.marcarComoPago(evento.pagamentoId, this.relogio.agora());
    await this.repositorio.salvar(pedido);
    this.registrarTransicao(pedido.id, StatusPedido.AGUARDANDO_PAGAMENTO, pedido.status);
    await this.eventBus.publicar(Eventos.PedidoPago, {
      pedidoId: pedido.id,
      compradorId: pedido.compradorId,
      pagamentoId: evento.pagamentoId,
      valorTotal: pedido.valorTotal,
      itens: [...pedido.itens],
      pagoEm: this.relogio.agora().toISOString(),
    });
  }

  async aoRecusarPagamento(evento: PayloadDe<typeof Eventos.PagamentoRecusado>): Promise<void> {
    const pedido = await this.obter(evento.pedidoId);
    if (pedido.status === StatusPedido.CANCELADO) {
      this.ignorarRepetido(pedido.id, pedido.status); // já processado
      return;
    }

    const anterior = pedido.status;
    const motivo = `Pagamento recusado: ${evento.motivo}`;
    pedido.cancelar(motivo, this.relogio.agora());
    await this.repositorio.salvar(pedido);
    this.registrarTransicao(pedido.id, anterior, pedido.status, motivo);
    await this.eventBus.publicar(Eventos.PedidoCancelado, {
      pedidoId: pedido.id,
      compradorId: pedido.compradorId,
      motivo,
      canceladoEm: this.relogio.agora().toISOString(),
    });
  }

  async aoAgendarEntrega(evento: PayloadDe<typeof Eventos.EntregaAgendada>): Promise<void> {
    const pedido = await this.obter(evento.pedidoId);
    if (pedido.status !== StatusPedido.PAGO) {
      this.ignorarRepetido(pedido.id, pedido.status); // já em entrega (ou estado que não admite)
      return;
    }

    pedido.marcarEmEntrega(evento.entregaId, this.relogio.agora());
    await this.repositorio.salvar(pedido);
    this.registrarTransicao(pedido.id, StatusPedido.PAGO, pedido.status, `frete ${reais(evento.valorFrete)}, ${evento.prazoDias} dias`);
  }

  // ── Narração (log didático) ──────────────────────────────────────────────────

  private registrarTransicao(pedidoId: string, de: StatusPedido, para: StatusPedido, observacao?: string): void {
    this.diario.registrar(`Status do pedido #${idCurto(pedidoId)}: ${de} → ${para}${observacao ? ` (${observacao})` : ''}`, {
      conceito: 'Conascência de execução',
      explicacao: 'A ordem das etapas está numa tabela única (TRANSICOES_PERMITIDAS). O agregado Pedido é o ÚNICO que muda o status e rejeita saltos inválidos.',
      nivel: 'sucesso',
    });
  }

  private ignorarRepetido(pedidoId: string, status: StatusPedido): void {
    this.diario.registrar(`Evento repetido ignorado: pedido #${idCurto(pedidoId)} já está em ${status}`, {
      conceito: 'Idempotência',
      explicacao: 'O broker garante entrega "pelo menos uma vez". Reprocessar o mesmo evento não pode mudar o resultado.',
      nivel: 'aviso',
    });
  }
}
