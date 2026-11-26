/**
 * CARGA INICIAL de dados de demonstração (somente desenvolvimento).
 *
 * Usa os SERVIÇOS dos módulos (não o banco direto): as regras de negócio valem
 * e os eventos são publicados — por isso a carga também aparece nos logs.
 */
import type { Aplicacao } from './app';
import { UnidadeMedida } from './modules/catalogo';
import type { ContaDemo } from './painel/rotasPainel';
import { Perfil } from './shared/perfil';

export const CONTAS_DEMO: ContaDemo[] = [
  { perfil: Perfil.PRODUTOR, nome: 'Maria Aparecida', email: 'maria@sitioboavista.com', senha: 'queijo123' },
  { perfil: Perfil.PRODUTOR, nome: 'João Batista', email: 'joao@fazendaaltamogiana.com', senha: 'cafe1234' },
  { perfil: Perfil.COMPRADOR, nome: 'Restaurante Sabor da Terra', email: 'compras@sabordaterra.com', senha: 'compras123' },
];

export interface DadosSemeados {
  produtos: { queijo: string; ovos: string; cafe: string };
}

export async function semearDadosDemo(sistema: Aplicacao): Promise<DadosSemeados> {
  const { autenticacao, produtores, catalogo } = sistema.modulos;
  const [contaMaria, contaJoao, contaComprador] = CONTAS_DEMO as [ContaDemo, ContaDemo, ContaDemo];

  return sistema.rastreador.executarFluxo(
    'Carga inicial: 2 produtores, 3 produtos e 1 comprador',
    async () => {
      const uMaria = await autenticacao.servico.registrar({ ...contaMaria, perfil: Perfil.PRODUTOR });
      const uJoao = await autenticacao.servico.registrar({ ...contaJoao, perfil: Perfil.PRODUTOR });
      await autenticacao.servico.registrar({ ...contaComprador, perfil: Perfil.COMPRADOR });

      await produtores.servico.cadastrar(uMaria.id, {
        nome: 'Maria Aparecida',
        documento: '123.456.789-09',
        propriedade: 'Sítio Boa Vista',
        municipio: 'Franca',
        uf: 'SP',
      });
      await produtores.servico.cadastrar(uJoao.id, {
        nome: 'João Batista',
        documento: '12.345.678/0001-95',
        propriedade: 'Fazenda Alta Mogiana',
        municipio: 'Pedregulho',
        uf: 'SP',
      });

      const queijo = await catalogo.servico.cadastrarProduto(uMaria.id, {
        nome: 'Queijo Minas Frescal',
        categoria: 'Laticínios',
        unidade: UnidadeMedida.KG,
        preco: 38.5,
        estoque: 20,
      });
      const ovos = await catalogo.servico.cadastrarProduto(uMaria.id, {
        nome: 'Ovos Caipira',
        categoria: 'Ovos',
        unidade: UnidadeMedida.DUZIA,
        preco: 14,
        estoque: 50,
      });
      const cafe = await catalogo.servico.cadastrarProduto(uJoao.id, {
        nome: 'Café Especial',
        categoria: 'Café',
        unidade: UnidadeMedida.KG,
        preco: 65,
        estoque: 30,
      });
      await sistema.eventBus.aguardarProcessamento();
      return { produtos: { queijo: queijo.produtoId, ovos: ovos.produtoId, cafe: cafe.produtoId } };
    },
    'carga-ini',
  );
}
