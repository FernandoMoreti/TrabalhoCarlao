import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ErroNaoEncontrado, ErroRegraNegocio, ErroValidacao } from '../../../shared/erros';
import { horaMinuto, idCurto, reais } from '../../../shared/observabilidade/formatacao';
import { DIARIO_SILENCIOSO, type Diario } from '../../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../../shared/relogio';
import { PRAZO_RESERVA_MINUTOS, Produto } from '../domain/Produto';
import { UnidadeMedida } from '../domain/UnidadeMedida';
import type { ProdutoRepositorio } from '../infra/ProdutoRepositorio';
import type { ProdutoresApi } from './portas';

export const CadastrarProdutoRequest = z.object({
  nome: z.string().trim().min(2),
  categoria: z.string().trim().min(2),
  unidade: z.nativeEnum(UnidadeMedida),
  preco: z.number().positive(),
  estoque: z.number().nonnegative(),
});
export type CadastrarProdutoRequest = z.infer<typeof CadastrarProdutoRequest>;

export interface ItemReserva {
  produtoId: string;
  quantidade: number;
}

/** Visão do produto exposta para fora do módulo (inclusive para a porta CatalogoApi de Pedidos). */
export interface ProdutoResumo {
  produtoId: string;
  produtorId: string;
  nome: string;
  categoria: string;
  unidade: UnidadeMedida;
  preco: number;
  estoque: number;
  estoqueDisponivel: number;
}

export class CatalogoService {
  constructor(
    private readonly repositorio: ProdutoRepositorio,
    private readonly produtores: ProdutoresApi,
    private readonly relogio: Relogio,
    private readonly diario: Diario = DIARIO_SILENCIOSO,
  ) {}

  async cadastrarProduto(usuarioId: string, dados: CadastrarProdutoRequest): Promise<ProdutoResumo> {
    const entrada = CadastrarProdutoRequest.safeParse(dados);
    if (!entrada.success) throw ErroValidacao.deZod(entrada.error, 'Dados do produto inválidos');

    // Dependência SÍNCRONA por porta: só produtor cadastrado pode anunciar.
    const produtor = await this.produtores.buscarPorUsuario(usuarioId);
    if (!produtor) {
      throw new ErroRegraNegocio('Cadastre-se como produtor (POST /produtores) antes de anunciar produtos');
    }
    const produto = new Produto({ id: randomUUID(), produtorId: produtor.produtorId, ...entrada.data });
    await this.repositorio.salvar(produto);
    this.diario.registrar(
      `Produto anunciado: ${produto.nome} — ${reais(produto.preco)}/${produto.unidade}, estoque ${produto.estoque} (produtor ${produtor.nome})`,
      { nivel: 'sucesso' },
    );
    return this.resumir(produto);
  }

  async listarProdutos(filtro: { categoria?: string; produtorId?: string } = {}): Promise<ProdutoResumo[]> {
    const produtos = await this.repositorio.listar(filtro);
    return produtos.map((p) => this.resumir(p));
  }

  async consultarProduto(produtoId: string): Promise<ProdutoResumo | null> {
    const produto = await this.repositorio.buscarPorId(produtoId);
    return produto ? this.resumir(produto) : null;
  }

  async obterProduto(produtoId: string): Promise<ProdutoResumo> {
    const produto = await this.consultarProduto(produtoId);
    if (!produto) throw new ErroNaoEncontrado('Produto não encontrado');
    return produto;
  }

  /**
   * Reserva TUDO-OU-NADA: primeiro verifica todos os itens; só então reserva.
   * Se qualquer item falhar, nenhum estoque é tocado.
   * (No monólito, as duas fases rodam sem `await` entre si → atômicas no event loop.
   *  Com PostgreSQL seria uma única transação no schema "catalogo".)
   */
  async reservarItens(pedidoId: string, itens: ItemReserva[]): Promise<void> {
    const agora = this.relogio.agora();

    // Agrupa itens repetidos do mesmo produto.
    const porProduto = new Map<string, number>();
    for (const item of itens) porProduto.set(item.produtoId, (porProduto.get(item.produtoId) ?? 0) + item.quantidade);

    const produtos: Array<{ produto: Produto; quantidade: number }> = [];
    for (const [produtoId, quantidade] of porProduto) {
      const produto = await this.repositorio.buscarPorId(produtoId);
      if (!produto) throw new ErroNaoEncontrado(`Produto ${produtoId} não encontrado`);
      produtos.push({ produto, quantidade });
    }

    // Fase 1: verificar tudo (sem efeitos colaterais).
    try {
      for (const { produto, quantidade } of produtos) produto.verificarDisponibilidade(quantidade, agora);
    } catch (erro) {
      this.diario.registrar(
        `Fase 1 (verificação) FALHOU: ${erro instanceof Error ? erro.message : String(erro)} → NENHUM estoque foi reservado`,
        {
          conceito: 'Tudo-ou-nada',
          explicacao: 'A reserva só começa depois que TODOS os itens passam na verificação. Como nada foi alterado, não há o que desfazer.',
          nivel: 'aviso',
        },
      );
      throw erro;
    }
    this.diario.registrar(`Fase 1 (verificação) OK: ${produtos.length} produto(s) com estoque suficiente — nada foi alterado ainda`, {
      conceito: 'Tudo-ou-nada',
    });

    // Fase 2: reservar tudo.
    for (const { produto, quantidade } of produtos) produto.reservar(pedidoId, quantidade, agora);
    for (const { produto } of produtos) await this.repositorio.salvar(produto);

    const expiraEm = new Date(agora.getTime() + PRAZO_RESERVA_MINUTOS * 60_000);
    this.diario.registrar(
      `Fase 2: estoque RESERVADO para o pedido #${idCurto(pedidoId)} até ${horaMinuto(expiraEm)} (${PRAZO_RESERVA_MINUTOS} min)`,
      {
        conceito: 'Conascência temporal',
        explicacao: `O pagamento precisa chegar em até ${PRAZO_RESERVA_MINUTOS} minutos. O "agora" vem do Relogio injetado, e reservas vencidas são ignoradas automaticamente pelo estoqueDisponivel(agora).`,
        detalhes: produtos.map(({ produto, quantidade }) => ({
          produto: produto.nome,
          reservado: `${quantidade} ${produto.unidade}`,
          disponivelAgora: produto.estoqueDisponivel(agora),
          estoqueFisico: produto.estoque,
        })),
        nivel: 'sucesso',
      },
    );
  }

  /** Reação a PedidoPago: reserva → baixa definitiva. Idempotente. */
  async confirmarReservasDoPedido(pedidoId: string): Promise<number> {
    const agora = this.relogio.agora();
    let confirmadas = 0;
    for (const produto of await this.repositorio.listarComReservaDoPedido(pedidoId)) {
      if (produto.confirmarReserva(pedidoId, agora)) confirmadas++;
      await this.repositorio.salvar(produto);
    }
    if (confirmadas > 0) {
      this.diario.registrar(`Reserva → BAIXA DEFINITIVA: ${confirmadas} produto(s) do pedido #${idCurto(pedidoId)} saíram do estoque físico`, {
        nivel: 'sucesso',
      });
    } else {
      this.diario.registrar(`Nenhuma reserva pendente para o pedido #${idCurto(pedidoId)} → evento repetido, nada a fazer`, {
        conceito: 'Idempotência',
        nivel: 'aviso',
      });
    }
    return confirmadas;
  }

  /** Reação a PedidoCancelado: devolve o estoque reservado. Idempotente. */
  async liberarReservasDoPedido(pedidoId: string): Promise<number> {
    let liberadas = 0;
    for (const produto of await this.repositorio.listarComReservaDoPedido(pedidoId)) {
      if (produto.liberarReserva(pedidoId)) liberadas++;
      await this.repositorio.salvar(produto);
    }
    this.diario.registrar(
      liberadas > 0
        ? `Reserva LIBERADA: ${liberadas} produto(s) do pedido #${idCurto(pedidoId)} voltaram a ficar disponíveis`
        : `Nenhuma reserva para liberar no pedido #${idCurto(pedidoId)} (já liberada ou expirada)`,
      {
        conceito: 'Compensação',
        explicacao: 'O cancelamento chegou como EVENTO: o Catálogo desfaz a própria reserva sem que Pedidos ou Pagamentos o chamem diretamente.',
        nivel: liberadas > 0 ? 'sucesso' : 'aviso',
      },
    );
    return liberadas;
  }

  private resumir(produto: Produto): ProdutoResumo {
    return {
      produtoId: produto.id,
      produtorId: produto.produtorId,
      nome: produto.nome,
      categoria: produto.categoria,
      unidade: produto.unidade,
      preco: produto.preco,
      estoque: produto.estoque,
      estoqueDisponivel: produto.estoqueDisponivel(this.relogio.agora()),
    };
  }
}
