import { criarAplicacao } from '../src/app';
import { UnidadeMedida } from '../src/modules/catalogo';
import { CanalConsole } from '../src/modules/notificacoes';
import { CriarPedidoRequest, MetodoPagamento } from '../src/modules/pedidos';
import { EventBusEmMemoria } from '../src/shared/events/EventBusEmMemoria';
import { Perfil } from '../src/shared/perfil';
import { RelogioFixo } from '../src/shared/relogio';

export const SEGREDO_TESTE = 'segredo-de-teste-123';

/** Monta o sistema inteiro pelo Composition Root, com relógio fixo e saídas silenciosas. */
export function criarCenario() {
  const relogio = new RelogioFixo('2026-11-26T12:00:00.000Z');
  const eventBus = new EventBusEmMemoria(relogio, () => {});
  const mensagens: string[] = [];
  const sistema = criarAplicacao({
    relogio,
    eventBus,
    segredoJwt: SEGREDO_TESTE,
    custoHash: 4,
    canalNotificacao: new CanalConsole((linha) => mensagens.push(linha)),
  });
  return { ...sistema, relogio, eventBus, mensagens };
}

export type Cenario = ReturnType<typeof criarCenario>;

/** Cadastra 2 produtores, 3 produtos e 1 comprador (dados da demonstração). */
export async function popularCatalogo(cenario: Cenario) {
  const { autenticacao, produtores, catalogo } = cenario.modulos;
  const uMaria = await autenticacao.servico.registrar({ nome: 'Maria', email: 'maria@teste.com', senha: 'senha123', perfil: Perfil.PRODUTOR });
  const uJoao = await autenticacao.servico.registrar({ nome: 'João', email: 'joao@teste.com', senha: 'senha123', perfil: Perfil.PRODUTOR });
  const comprador = await autenticacao.servico.registrar({ nome: 'Comprador', email: 'comprador@teste.com', senha: 'senha123', perfil: Perfil.COMPRADOR });

  const maria = await produtores.servico.cadastrar(uMaria.id, { nome: 'Maria', documento: '12345678909', propriedade: 'Sítio Boa Vista', municipio: 'Franca', uf: 'SP' });
  const joao = await produtores.servico.cadastrar(uJoao.id, { nome: 'João', documento: '12345678000195', propriedade: 'Fazenda Alta Mogiana', municipio: 'Pedregulho', uf: 'SP' });

  const queijo = await catalogo.servico.cadastrarProduto(uMaria.id, { nome: 'Queijo Minas Frescal', categoria: 'Laticínios', unidade: UnidadeMedida.KG, preco: 38.5, estoque: 20 });
  const ovos = await catalogo.servico.cadastrarProduto(uMaria.id, { nome: 'Ovos Caipira', categoria: 'Ovos', unidade: UnidadeMedida.DUZIA, preco: 14, estoque: 50 });
  const cafe = await catalogo.servico.cadastrarProduto(uJoao.id, { nome: 'Café Especial', categoria: 'Café', unidade: UnidadeMedida.KG, preco: 65, estoque: 30 });

  await cenario.eventBus.aguardarProcessamento();
  return { uMaria, uJoao, comprador, maria, joao, queijo, ovos, cafe };
}

export function pedidoDe(compradorId: string, itens: Array<{ produtoId: string; quantidade: number }>, metodo = MetodoPagamento.PIX) {
  return new CriarPedidoRequest({ compradorId, metodoPagamento: metodo, itens });
}
