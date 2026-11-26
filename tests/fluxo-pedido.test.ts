import { beforeEach, describe, expect, it } from 'vitest';
import { ErroEstoqueInsuficiente } from '../src/modules/catalogo';
import { StatusPagamento } from '../src/modules/pagamentos';
import { StatusPedido } from '../src/modules/pedidos';
import { Eventos } from '../src/shared/events/eventos';
import { criarCenario, pedidoDe, popularCatalogo, type Cenario } from './helpers';

describe('Fluxo do pedido orientado a eventos', () => {
  let cenario: Cenario;
  let dados: Awaited<ReturnType<typeof popularCatalogo>>;

  beforeEach(async () => {
    cenario = criarCenario();
    dados = await popularCatalogo(cenario);
  });

  it('caminho feliz completo: pedido de dois produtores termina EM_ENTREGA com repasse, frete, baixa de estoque e relatório', async () => {
    const { pedidos, pagamentos, logistica, catalogo, relatorios, notificacoes } = cenario.modulos;
    const { comprador, queijo, ovos, cafe, maria, joao } = dados;

    const pedido = await pedidos.servico.criarPedido(
      pedidoDe(comprador.id, [
        { produtoId: queijo.produtoId, quantidade: 2 },
        { produtoId: ovos.produtoId, quantidade: 3 },
        { produtoId: cafe.produtoId, quantidade: 1 },
      ]),
    );

    // Resposta imediata: ainda aguardando o pagamento (consistência eventual).
    expect(pedido.status).toBe(StatusPedido.AGUARDANDO_PAGAMENTO);
    expect(pedido.valorTotal).toBe(184);
    expect((await catalogo.servico.obterProduto(queijo.produtoId)).estoqueDisponivel).toBe(18);

    await cenario.eventBus.aguardarProcessamento();

    const final = await pedidos.servico.obter(pedido.id);
    expect(final.status).toBe(StatusPedido.EM_ENTREGA);
    expect(final.historico.map((h) => h.status)).toEqual([
      StatusPedido.AGUARDANDO_PAGAMENTO,
      StatusPedido.PAGO,
      StatusPedido.EM_ENTREGA,
    ]);

    // Ordem dos eventos conduzida pela coreografia.
    const nomes = cenario.eventBus.publicados.map((e) => e.nome).filter((n) => n !== Eventos.ProdutorCadastrado);
    expect(nomes).toEqual([Eventos.PedidoCriado, Eventos.PagamentoAprovado, Eventos.PedidoPago, Eventos.EntregaAgendada]);

    // Repasses com taxa de 5%.
    const pagamento = await pagamentos.servico.consultarPorPedido(pedido.id);
    expect(pagamento.status).toBe(StatusPagamento.APROVADO);
    expect(pagamento.repasses).toEqual(
      expect.arrayContaining([
        { produtorId: maria.id, valorBruto: 119, taxaPlataforma: 5.95, valorLiquido: 113.05 },
        { produtorId: joao.id, valorBruto: 65, taxaPlataforma: 3.25, valorLiquido: 61.75 },
      ]),
    );

    // Frete regional: 12 + 1,5 × 6 unidades = 21; prazo 2 dias.
    const entrega = await logistica.servico.consultarPorPedido(pedido.id);
    expect(entrega.valorFrete).toBe(21);
    expect(entrega.prazoDias).toBe(2);

    // Reserva convertida em baixa definitiva.
    const queijoFinal = await catalogo.servico.obterProduto(queijo.produtoId);
    expect(queijoFinal.estoque).toBe(18);
    expect(queijoFinal.estoqueDisponivel).toBe(18);

    // Projeção de leitura.
    const vendas = await relatorios.servico.vendasPorProdutor();
    expect(vendas.find((v) => v.produtorId === maria.id)?.totalVendido).toBe(119);
    expect((await relatorios.servico.produtosMaisVendidos())[0]?.nomeProduto).toBe('Ovos Caipira');

    // 2 boas-vindas + criado + pago + entrega.
    expect(await notificacoes.servico.listarTodas()).toHaveLength(5);
    expect(cenario.eventBus.falhas).toHaveLength(0);
  });

  it('pagamento recusado cancela o pedido e DEVOLVE o estoque reservado', async () => {
    const { pedidos, catalogo } = cenario.modulos;
    const { comprador, cafe } = dados;

    // 16 kg × R$ 65 = R$ 1.040 > limite de R$ 1.000 do gateway fake
    const pedido = await pedidos.servico.criarPedido(pedidoDe(comprador.id, [{ produtoId: cafe.produtoId, quantidade: 16 }]));
    expect((await catalogo.servico.obterProduto(cafe.produtoId)).estoqueDisponivel).toBe(14);

    await cenario.eventBus.aguardarProcessamento();

    const final = await pedidos.servico.obter(pedido.id);
    expect(final.status).toBe(StatusPedido.CANCELADO);
    expect(final.motivoCancelamento).toMatch(/Pagamento recusado/);
    const cafeFinal = await catalogo.servico.obterProduto(cafe.produtoId);
    expect(cafeFinal.estoqueDisponivel).toBe(30);
    expect(cafeFinal.estoque).toBe(30);
    expect(cenario.eventBus.publicados.map((e) => e.nome)).toContain(Eventos.PedidoCancelado);
  });

  it('estoque insuficiente rejeita o pedido inteiro (tudo-ou-nada) e não reserva nada', async () => {
    const { pedidos, catalogo } = cenario.modulos;
    const { comprador, queijo, cafe } = dados;

    await expect(
      pedidos.servico.criarPedido(
        pedidoDe(comprador.id, [
          { produtoId: queijo.produtoId, quantidade: 2 }, // disponível
          { produtoId: cafe.produtoId, quantidade: 31 }, // só há 30
        ]),
      ),
    ).rejects.toBeInstanceOf(ErroEstoqueInsuficiente);

    expect((await catalogo.servico.obterProduto(queijo.produtoId)).estoqueDisponivel).toBe(20);
    expect((await catalogo.servico.obterProduto(cafe.produtoId)).estoqueDisponivel).toBe(30);
    expect(cenario.eventBus.publicados.map((e) => e.nome)).not.toContain(Eventos.PedidoCriado);
  });

  it('consumidores são idempotentes: o mesmo evento entregue duas vezes não cobra nem contabiliza em dobro', async () => {
    const { pedidos, pagamentos, relatorios } = cenario.modulos;
    const { comprador, ovos } = dados;
    const pedido = await pedidos.servico.criarPedido(pedidoDe(comprador.id, [{ produtoId: ovos.produtoId, quantidade: 2 }]));
    await cenario.eventBus.aguardarProcessamento();

    // Reentrega (como faria um broker "pelo menos uma vez").
    const criado = cenario.eventBus.publicados.find((e) => e.nome === Eventos.PedidoCriado)!;
    const pago = cenario.eventBus.publicados.find((e) => e.nome === Eventos.PedidoPago)!;
    await cenario.eventBus.publicar(Eventos.PedidoCriado, criado.payload as never);
    await cenario.eventBus.publicar(Eventos.PedidoPago, pago.payload as never);
    await cenario.eventBus.aguardarProcessamento();

    expect(await pagamentos.servico.listar()).toHaveLength(1);
    expect((await relatorios.servico.produtosMaisVendidos())[0]?.quantidadeVendida).toBe(2);
    expect((await pedidos.servico.obter(pedido.id)).status).toBe(StatusPedido.EM_ENTREGA);
  });
});
