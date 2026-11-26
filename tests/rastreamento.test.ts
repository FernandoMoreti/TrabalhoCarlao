import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Eventos } from '../src/shared/events/eventos';
import { EventBusRastreado } from '../src/shared/observabilidade/EventBusRastreado';
import { ImpressoraConsole } from '../src/shared/observabilidade/ImpressoraConsole';
import { Rastreador } from '../src/shared/observabilidade/Rastreador';
import { EventBusEmMemoria } from '../src/shared/events/EventBusEmMemoria';
import { RelogioFixo } from '../src/shared/relogio';
import { criarCenario, popularCatalogo, type Cenario } from './helpers';

/**
 * Observabilidade: os logs precisam provar, etapa por etapa, o que a
 * arquitetura promete (correlação, causalidade, portas, isolamento de falhas)
 * — sem vazar segredos.
 */
describe('Rastreamento ponta a ponta (logs didáticos)', () => {
  let cenario: Cenario;
  let dados: Awaited<ReturnType<typeof popularCatalogo>>;
  let tokenComprador: string;

  beforeEach(async () => {
    cenario = criarCenario();
    dados = await popularCatalogo(cenario);
    tokenComprador = (await request(cenario.app).post('/auth/login').send({ email: 'comprador@teste.com', senha: 'senha123' })).body.token;
  });

  it('um ÚNICO ID de correlação liga a requisição HTTP a toda a cascata de eventos', async () => {
    const resposta = await request(cenario.app)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenComprador}`)
      .send({ metodoPagamento: 'PIX', itens: [{ produtoId: dados.queijo.produtoId, quantidade: 2 }, { produtoId: dados.cafe.produtoId, quantidade: 1 }] })
      .expect(201);
    await cenario.eventBus.aguardarProcessamento();

    const correlacao = resposta.headers['x-correlacao-id'] as string;
    expect(correlacao).toMatch(/^[0-9a-f]{8}$/);

    const fluxo = cenario.rastreador.fluxo(correlacao);
    const tipos = new Set(fluxo.map((r) => r.tipo));
    for (const tipo of ['http-entrada', 'porta-chamada', 'porta-retorno', 'evento-publicado', 'evento-recebido', 'evento-concluido', 'atividade', 'http-saida', 'fluxo-concluido']) {
      expect(tipos, `faltou o tipo ${tipo}`).toContain(tipo);
    }
    // Quem publicou cada evento (decorator etiquetado por módulo no Composition Root)
    const publicacoes = fluxo.filter((r) => r.tipo === 'evento-publicado').map((r) => `${r.modulo}:${r.evento?.nome}`);
    expect(publicacoes).toEqual([
      'pedidos:PedidoCriado',
      'pagamentos:PagamentoAprovado',
      'pedidos:PedidoPago',
      'logistica:EntregaAgendada',
    ]);
    // Porta síncrona Pedidos → Catálogo aparece com origem e destino
    expect(fluxo.some((r) => r.tipo === 'porta-chamada' && r.modulo === 'pedidos' && r.destino === 'catalogo')).toBe(true);

    // A resposta 201 é registrada ANTES de o primeiro consumidor receber o evento (assincronia real)
    const seqSaida = fluxo.find((r) => r.tipo === 'http-saida')!.seq;
    const seqPrimeiraEntrega = fluxo.find((r) => r.tipo === 'evento-recebido')!.seq;
    expect(seqSaida).toBeLessThan(seqPrimeiraEntrega);

    // O fluxo só termina quando toda a cascata termina
    const fim = fluxo.at(-1)!;
    expect(fim.tipo).toBe('fluxo-concluido');
    expect((fim.detalhes as { cadeia: string }).cadeia).toBe('PedidoCriado → PagamentoAprovado → PedidoPago → EntregaAgendada');
  });

  it('o envelope carrega correlacaoId e causadoPor (cadeia causal entre eventos)', async () => {
    await request(cenario.app)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenComprador}`)
      .send({ metodoPagamento: 'PIX', itens: [{ produtoId: dados.ovos.produtoId, quantidade: 1 }] })
      .expect(201);
    await cenario.eventBus.aguardarProcessamento();

    const evento = (nome: string) => cenario.eventBus.publicados.find((e) => e.nome === nome)!;
    const criado = evento(Eventos.PedidoCriado);
    const aprovado = evento(Eventos.PagamentoAprovado);
    const pago = evento(Eventos.PedidoPago);
    const entrega = evento(Eventos.EntregaAgendada);

    expect(criado.causadoPor).toBeUndefined(); // causado pela requisição, não por outro evento
    expect(aprovado.causadoPor).toBe(criado.id);
    expect(pago.causadoPor).toBe(aprovado.id);
    expect(entrega.causadoPor).toBe(pago.id);
    expect(new Set([criado, aprovado, pago, entrega].map((e) => e.correlacaoId)).size).toBe(1);

    // A profundidade cresce a cada salto da cascata (indentação do log)
    const profundidade = (nome: string) =>
      cenario.rastreador.historico().find((r) => r.tipo === 'evento-publicado' && r.evento?.nome === nome)!.profundidade;
    expect([Eventos.PedidoCriado, Eventos.PagamentoAprovado, Eventos.PedidoPago, Eventos.EntregaAgendada].map(profundidade)).toEqual([0, 1, 2, 3]);
  });

  it('senhas nunca aparecem nos logs e tokens aparecem redigidos', async () => {
    await request(cenario.app).post('/auth/login').send({ email: 'maria@teste.com', senha: 'senha123' }).expect(200);
    const tudo = JSON.stringify(cenario.rastreador.historico());
    expect(tudo).not.toContain('senha123');
    expect(tudo).toContain('(redigido)');
    expect(tudo).not.toContain(tokenComprador);
  });

  it('erros HTTP explicam qual erro de domínio virou qual status', async () => {
    const resposta = await request(cenario.app)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenComprador}`)
      .send({ metodoPagamento: 'PIX', itens: [{ produtoId: dados.ovos.produtoId, quantidade: 999 }] })
      .expect(422);
    const fluxo = cenario.rastreador.fluxo(resposta.headers['x-correlacao-id'] as string);
    const saida = fluxo.find((r) => r.tipo === 'http-saida')!;
    expect(saida.titulo).toContain('ESTOQUE_INSUFICIENTE');
    expect(saida.explicacao).toContain('ErroRegraNegocio → 422');
    expect(fluxo.some((r) => r.tipo === 'atividade' && r.conceito === 'Tudo-ou-nada' && r.nivel === 'aviso')).toBe(true);
    expect(fluxo.some((r) => r.tipo === 'evento-publicado')).toBe(false); // nada foi publicado
  });

  it('falha de consumidor e contrato inválido ficam visíveis no log, sem derrubar o publicador', async () => {
    const rastreador = new Rastreador();
    const bus = new EventBusEmMemoria(new RelogioFixo('2026-11-26T12:00:00.000Z'), () => {});
    const doModulo = (m: string) => new EventBusRastreado(bus, rastreador, m);
    doModulo('relatorios').assinar(Eventos.ProdutorCadastrado, 'relatorios', () => {
      throw new Error('banco de relatórios fora do ar');
    });
    doModulo('notificacoes').assinar(Eventos.ProdutorCadastrado, 'notificacoes', () => {});

    await rastreador.executarFluxo('teste', async () => {
      await doModulo('produtores').publicar(Eventos.ProdutorCadastrado, { produtorId: 'p1', usuarioId: 'u1', nome: 'Maria', municipio: 'Franca', uf: 'SP' });
      await expect(
        doModulo('produtores').publicar(Eventos.ProdutorCadastrado, { produtorId: 'p1' } as never),
      ).rejects.toThrow();
    });
    await bus.aguardarProcessamento();

    const registros = rastreador.historico();
    expect(registros.some((r) => r.tipo === 'evento-falhou' && r.modulo === 'relatorios' && r.conceito === 'Isolamento de falhas')).toBe(true);
    expect(registros.some((r) => r.tipo === 'evento-concluido' && r.modulo === 'notificacoes')).toBe(true);
    expect(registros.some((r) => r.tipo === 'contrato-rejeitado' && r.conceito === 'Conascência de tipo')).toBe(true);
    expect(registros.at(-1)).toMatchObject({ tipo: 'fluxo-concluido', nivel: 'aviso' });
  });

  it('a impressora de terminal mostra a cascata com conceitos e explicações', async () => {
    const linhas: string[] = [];
    new ImpressoraConsole({ cores: false, escrever: (l) => linhas.push(l) }).conectar(cenario.rastreador);
    await request(cenario.app)
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenComprador}`)
      .send({ metodoPagamento: 'PIX', itens: [{ produtoId: dados.queijo.produtoId, quantidade: 1 }] })
      .expect(201);
    await cenario.eventBus.aguardarProcessamento();

    const texto = linhas.join('\n');
    expect(texto).toContain('▶ POST /pedidos');
    expect(texto).toContain('🔌 PORTA SÍNCRONA pedidos ──► catalogo');
    expect(texto).toContain('📣 publicou PedidoCriado');
    expect(texto).toContain('o broker vai entregar para: pagamentos, notificacoes');
    expect(texto).toContain('[Conascência temporal]');
    expect(texto).toContain('💡 Topologia BROKER');
    expect(texto).toContain('◀ 201 Created');
    expect(texto).toContain('cadeia de eventos: PedidoCriado → PagamentoAprovado → PedidoPago → EntregaAgendada');
    expect(texto).not.toMatch(/\x1b\[/); // sem códigos de cor quando desligados
  });
});
