import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Perfil } from '../src/shared/perfil';
import { criarCenario, type Cenario } from './helpers';

describe('API REST (Express) — autenticação, perfis e mapeamento de erros', () => {
  let cenario: Cenario;
  const api = () => request(cenario.app);

  const registrarELogar = async (email: string, perfil: Perfil.PRODUTOR | Perfil.COMPRADOR) => {
    await api().post('/auth/registrar').send({ nome: 'Usuário', email, senha: 'senha123', perfil }).expect(201);
    const { body } = await api().post('/auth/login').send({ email, senha: 'senha123' }).expect(200);
    return body.token as string;
  };

  beforeEach(() => {
    cenario = criarCenario();
  });

  it('fluxo completo pela API: produtor anuncia, comprador compra, admin vê relatório', async () => {
    const tokenProdutor = await registrarELogar('produtor@teste.com', Perfil.PRODUTOR);
    const tokenComprador = await registrarELogar('comprador@teste.com', Perfil.COMPRADOR);
    await cenario.modulos.autenticacao.servico.registrar({ nome: 'Admin', email: 'admin@teste.com', senha: 'admin123', perfil: Perfil.ADMIN });
    const tokenAdmin = (await api().post('/auth/login').send({ email: 'admin@teste.com', senha: 'admin123' })).body.token as string;

    const produtor = await api()
      .post('/produtores')
      .set('Authorization', `Bearer ${tokenProdutor}`)
      .send({ nome: 'Maria', documento: '123.456.789-09', propriedade: 'Sítio', municipio: 'Franca', uf: 'sp' })
      .expect(201);
    expect(produtor.body.documento).toBe('*******8909'); // dado pessoal mascarado
    await api().get(`/produtores/${produtor.body.id}`).expect(200);

    const produto = await api()
      .post('/produtos')
      .set('Authorization', `Bearer ${tokenProdutor}`)
      .send({ nome: 'Queijo Minas Frescal', categoria: 'Laticínios', unidade: 'KG', preco: 38.5, estoque: 10 })
      .expect(201);
    const vitrine = await api().get('/produtos').expect(200);
    expect(vitrine.body).toHaveLength(1);

    const pedido = await api()
      .post('/pedidos')
      .set('Authorization', `Bearer ${tokenComprador}`)
      .send({ metodoPagamento: 'PIX', itens: [{ produtoId: produto.body.produtoId, quantidade: 2 }] })
      .expect(201);
    expect(pedido.body.status).toBe('AGUARDANDO_PAGAMENTO');

    await cenario.eventBus.aguardarProcessamento();

    const consultado = await api().get(`/pedidos/${pedido.body.id}`).set('Authorization', `Bearer ${tokenComprador}`).expect(200);
    expect(consultado.body.status).toBe('EM_ENTREGA');

    // Outro comprador não pode ver o pedido; o ADMIN pode.
    const tokenIntruso = await registrarELogar('intruso@teste.com', Perfil.COMPRADOR);
    await api().get(`/pedidos/${pedido.body.id}`).set('Authorization', `Bearer ${tokenIntruso}`).expect(403);
    await api().get(`/pedidos/${pedido.body.id}`).set('Authorization', `Bearer ${tokenAdmin}`).expect(200);

    const relatorio = await api().get('/relatorios/vendas-por-produtor').set('Authorization', `Bearer ${tokenAdmin}`).expect(200);
    expect(relatorio.body[0].totalVendido).toBe(77);
    await api().get('/relatorios/produtos-mais-vendidos').set('Authorization', `Bearer ${tokenAdmin}`).expect(200);
  });

  it('mapeia erros de domínio para status HTTP (400/401/403/404/409/422)', async () => {
    const tokenComprador = await registrarELogar('c@teste.com', Perfil.COMPRADOR);
    const tokenProdutor = await registrarELogar('p@teste.com', Perfil.PRODUTOR);
    const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

    // 400 — DTO inválido
    const invalido = await api().post('/pedidos').set(auth(tokenComprador)).send({ metodoPagamento: 'PIX', itens: [] }).expect(400);
    expect(invalido.body.erro.codigo).toBe('VALIDACAO');
    // 401 — sem token
    await api().post('/pedidos').send({}).expect(401);
    // 403 — perfil errado (produtor tentando comprar; comprador tentando ver relatório)
    await api().post('/pedidos').set(auth(tokenProdutor)).send({}).expect(403);
    await api().get('/relatorios/vendas-por-produtor').set(auth(tokenComprador)).expect(403);
    // 404 — produto inexistente
    await api().post('/pedidos').set(auth(tokenComprador)).send({ metodoPagamento: 'PIX', itens: [{ produtoId: 'nao-existe', quantidade: 1 }] }).expect(404);
    // 409 — e-mail duplicado
    await api().post('/auth/registrar').send({ nome: 'Outro', email: 'c@teste.com', senha: 'senha123', perfil: 'COMPRADOR' }).expect(409);
    // 422 — produtor sem cadastro de produtor tentando anunciar
    await api().post('/produtos').set(auth(tokenProdutor)).send({ nome: 'Café', categoria: 'Café', unidade: 'KG', preco: 65, estoque: 5 }).expect(422);
    // 400 — ADMIN não pode ser registrado pela rota pública
    await api().post('/auth/registrar').send({ nome: 'Hacker', email: 'h@teste.com', senha: 'senha123', perfil: 'ADMIN' }).expect(400);
  });

  it('rejeita token adulterado com 401', async () => {
    const token = await registrarELogar('c@teste.com', Perfil.COMPRADOR);
    const [cabecalho, payload, assinatura] = token.split('.');
    const conteudo = JSON.parse(Buffer.from(payload!, 'base64url').toString());
    conteudo.perfil = 'ADMIN';
    const adulterado = `${cabecalho}.${Buffer.from(JSON.stringify(conteudo)).toString('base64url')}.${assinatura}`;

    const resposta = await api().get('/relatorios/vendas-por-produtor').set('Authorization', `Bearer ${adulterado}`).expect(401);
    expect(resposta.body.erro.codigo).toBe('NAO_AUTENTICADO');
  });
});
