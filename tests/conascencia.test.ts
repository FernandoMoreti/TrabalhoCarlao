import { describe, expect, it } from 'vitest';
import { PRAZO_RESERVA_MINUTOS } from '../src/modules/catalogo';
import { CriarPedidoRequest, ErroTransicaoInvalida, MetodoPagamento, Pedido, StatusPedido } from '../src/modules/pedidos';
import { TokenService } from '../src/modules/autenticacao';
import { ErroContratoEvento, ErroNaoAutenticado, ErroValidacao } from '../src/shared/erros';
import { EventBusEmMemoria } from '../src/shared/events/EventBusEmMemoria';
import { Eventos } from '../src/shared/events/eventos';
import { Perfil } from '../src/shared/perfil';
import { RelogioFixo } from '../src/shared/relogio';
import { criarCenario, popularCatalogo } from './helpers';

describe('Conascência de POSIÇÃO → NOME: DTO CriarPedidoRequest', () => {
  it('aceita campos nomeados válidos', () => {
    const dto = new CriarPedidoRequest({ compradorId: 'c1', metodoPagamento: MetodoPagamento.PIX, itens: [{ produtoId: 'p1', quantidade: 2 }] });
    expect(dto.itens[0]).toEqual({ produtoId: 'p1', quantidade: 2 });
  });

  it.each([
    ['sem itens', { compradorId: 'c1', metodoPagamento: 'PIX', itens: [] }],
    ['quantidade negativa', { compradorId: 'c1', metodoPagamento: 'PIX', itens: [{ produtoId: 'p1', quantidade: -1 }] }],
    ['método de pagamento inválido', { compradorId: 'c1', metodoPagamento: 'FIADO', itens: [{ produtoId: 'p1', quantidade: 1 }] }],
    ['quantidade como texto', { compradorId: 'c1', metodoPagamento: 'PIX', itens: [{ produtoId: 'p1', quantidade: '2' }] }],
  ])('rejeita DTO inválido: %s', (_caso, dados) => {
    expect(() => new CriarPedidoRequest(dados as never)).toThrow(ErroValidacao);
  });
});

describe('Conascência de TIPO: contratos Zod validados na publicação', () => {
  it('rejeita evento fora do contrato e NÃO entrega aos consumidores', async () => {
    const bus = new EventBusEmMemoria(new RelogioFixo(), () => {});
    let recebidos = 0;
    bus.assinar(Eventos.PagamentoAprovado, 'teste', () => {
      recebidos++;
    });

    // valor como texto "R$ 184,00" — quebraria o cálculo de repasse lá no consumidor
    await expect(
      bus.publicar(Eventos.PagamentoAprovado, { pedidoId: 'p1', pagamentoId: 'pg1', valor: 'R$ 184,00', aprovadoEm: 'ontem' } as never),
    ).rejects.toBeInstanceOf(ErroContratoEvento);

    await bus.aguardarProcessamento();
    expect(recebidos).toBe(0);
    expect(bus.publicados).toHaveLength(0);
  });

  it('envelope tem id, nome, versao, ocorridoEm e payload', async () => {
    const bus = new EventBusEmMemoria(new RelogioFixo('2026-11-26T12:00:00.000Z'), () => {});
    const envelope = await bus.publicar(Eventos.PagamentoAprovado, {
      pedidoId: 'p1',
      pagamentoId: 'pg1',
      valor: 184,
      aprovadoEm: '2026-11-26T12:00:00.000Z',
    });
    expect(envelope).toMatchObject({ nome: 'PagamentoAprovado', versao: 1, ocorridoEm: '2026-11-26T12:00:00.000Z' });
    expect(envelope.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('entrega é assíncrona e a falha de um consumidor fica isolada', async () => {
    const bus = new EventBusEmMemoria(new RelogioFixo(), () => {});
    const ordem: string[] = [];
    bus.assinar(Eventos.PedidoCancelado, 'quebrado', () => {
      throw new Error('provedor de SMS fora do ar');
    });
    bus.assinar(Eventos.PedidoCancelado, 'saudavel', () => {
      ordem.push('consumidor');
    });

    await bus.publicar(Eventos.PedidoCancelado, { pedidoId: 'p1', compradorId: 'c1', motivo: 'teste', canceladoEm: '2026-11-26T12:00:00.000Z' });
    ordem.push('publicador seguiu');
    await bus.aguardarProcessamento();

    expect(ordem).toEqual(['publicador seguiu', 'consumidor']);
    expect(bus.falhas).toHaveLength(1);
    expect(bus.falhas[0]?.consumidor).toBe('quebrado');
  });
});

describe('Conascência de EXECUÇÃO reduzida: tabela de transições', () => {
  const novoPedido = () =>
    new Pedido('p1', 'c1', MetodoPagamento.PIX, [
      { produtoId: 'x', produtorId: 'y', nomeProduto: 'Queijo', unidade: 'KG', quantidade: 1, precoUnitario: 10, subtotal: 10 },
    ], new Date());

  it('não permite ir de AGUARDANDO_PAGAMENTO direto para EM_ENTREGA', () => {
    expect(() => novoPedido().marcarEmEntrega('e1', new Date())).toThrow(ErroTransicaoInvalida);
  });

  it('não permite pagar um pedido cancelado', () => {
    const pedido = novoPedido();
    pedido.cancelar('desistência', new Date());
    expect(() => pedido.marcarComoPago('pg1', new Date())).toThrow(ErroTransicaoInvalida);
    expect(pedido.status).toBe(StatusPedido.CANCELADO);
  });

  it('percorre a ordem válida até ENTREGUE', () => {
    const pedido = novoPedido();
    pedido.marcarComoPago('pg1', new Date());
    pedido.marcarEmEntrega('e1', new Date());
    pedido.marcarComoEntregue(new Date());
    expect(pedido.historico.map((h) => h.status)).toEqual([
      StatusPedido.AGUARDANDO_PAGAMENTO,
      StatusPedido.PAGO,
      StatusPedido.EM_ENTREGA,
      StatusPedido.ENTREGUE,
    ]);
  });
});

describe('Conascência TEMPORAL controlada: reserva expira em 15 minutos (RelogioFixo)', () => {
  it('o estoque reservado volta sozinho após o prazo, sem job externo', async () => {
    const cenario = criarCenario();
    const { cafe } = await popularCatalogo(cenario);
    const { catalogo } = cenario.modulos;
    expect(PRAZO_RESERVA_MINUTOS).toBe(15);

    await catalogo.servico.reservarItens('pedido-abandonado', [{ produtoId: cafe.produtoId, quantidade: 10 }]);
    expect((await catalogo.servico.obterProduto(cafe.produtoId)).estoqueDisponivel).toBe(20);

    cenario.relogio.avancarMinutos(14);
    expect((await catalogo.servico.obterProduto(cafe.produtoId)).estoqueDisponivel).toBe(20);

    cenario.relogio.avancarMinutos(2); // 16 minutos depois
    const cafeDepois = await catalogo.servico.obterProduto(cafe.produtoId);
    expect(cafeDepois.estoqueDisponivel).toBe(30);
    expect(cafeDepois.estoque).toBe(30);
  });
});

describe('Conascência de ALGORITMO localizada: TokenService', () => {
  const tokens = new TokenService('segredo-super-secreto');
  const usuario = { usuarioId: 'u1', email: 'a@b.com', perfil: Perfil.COMPRADOR };

  it('valida o token que ele mesmo gerou', () => {
    expect(tokens.validar(tokens.gerar(usuario))).toEqual(usuario);
  });

  it('rejeita token ADULTERADO (payload trocado para ADMIN)', () => {
    const [cabecalho, , assinatura] = tokens.gerar(usuario).split('.');
    const payloadFalso = Buffer.from(JSON.stringify({ sub: 'u1', email: 'a@b.com', perfil: 'ADMIN' })).toString('base64url');
    expect(() => tokens.validar(`${cabecalho}.${payloadFalso}.${assinatura}`)).toThrow(ErroNaoAutenticado);
  });

  it('rejeita token assinado com outro segredo', () => {
    const outro = new TokenService('outro-segredo-qualquer');
    expect(() => tokens.validar(outro.gerar(usuario))).toThrow(ErroNaoAutenticado);
  });
});
