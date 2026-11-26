import { Eventos, type NomeEvento } from '../events/eventos';

/**
 * Textos DIDÁTICOS exibidos no terminal e no painel. Não têm efeito no
 * comportamento: servem para que cada linha de log diga QUAL CONCEITO de
 * arquitetura aquela etapa demonstra (Richards & Ford).
 */

/** O que cada evento significa no negócio e por que ele é assíncrono. */
export const EXPLICACOES_EVENTOS: Record<NomeEvento, string> = {
  [Eventos.ProdutorCadastrado]:
    'Produtores registrou um fato. Ele não sabe que Notificações vai dar boas-vindas: Ce = 0 em relação aos consumidores.',
  [Eventos.PedidoCriado]:
    'O pedido já foi salvo e o comprador já recebeu 201. O pagamento acontece DEPOIS, de forma assíncrona (consistência eventual).',
  [Eventos.PagamentoAprovado]:
    'Pagamentos NÃO altera o pedido: só publica o resultado. Quem muda o status é o próprio agregado Pedido (coesão).',
  [Eventos.PagamentoRecusado]:
    'Falha de negócio também é um fato. Pedidos reage cancelando, e o Catálogo devolve o estoque — sem chamada direta entre eles.',
  [Eventos.PedidoPago]:
    'Um evento, QUATRO consumidores independentes (Catálogo, Logística, Relatórios, Notificações). Adicionar um quinto não muda Pedidos.',
  [Eventos.PedidoCancelado]:
    'Compensação por evento: o Catálogo libera a reserva. Pedidos não conhece o Catálogo para isso (só pela porta, na criação).',
  [Eventos.EntregaAgendada]:
    'Logística informa a entrega; Pedidos avança para EM_ENTREGA. O frete foi calculado por uma Strategy (CalculadoraFrete).',
};

/** Explicação dos tipos de etapa (legenda do painel e do terminal). */
export const EXPLICACOES_ETAPAS = {
  http: 'Borda do sistema: a requisição entra pela camada HTTP do módulo, que só traduz HTTP ↔ DTO.',
  porta:
    'Chamada SÍNCRONA por PORTA: a interface foi definida pelo módulo CONSUMIDOR e o adaptador foi montado no Composition Root (src/app.ts). É a única forma de um módulo pedir algo a outro na hora.',
  publicacao:
    'Topologia BROKER: o publicador entrega o evento ao barramento e segue em frente. Ele não sabe quem vai consumir.',
  entrega:
    'O broker entregou o evento ao consumidor em outro "tique" do event loop (setImmediate), imitando uma fila real.',
  falha:
    'Isolamento de falhas: o erro deste consumidor foi registrado, mas o publicador e os demais consumidores seguiram normalmente.',
  contrato:
    'Conascência de TIPO explicitada: o payload foi REJEITADO na publicação por violar o contrato Zod, antes de chegar a qualquer consumidor.',
} as const;

/** Significado de cada status HTTP de erro (mapeamento da tabela única em tratadorErros.ts). */
export const EXPLICACOES_STATUS: Record<number, string> = {
  400: 'ErroValidacao → 400: a entrada violou o contrato (Zod) ainda na borda; nenhum caso de uso foi executado.',
  401: 'ErroNaoAutenticado → 401: sem token válido. O middleware autenticar barrou antes da rota.',
  403: 'ErroAcessoNegado → 403: token válido, mas o perfil não tem permissão (exigirPerfil).',
  404: 'ErroNaoEncontrado → 404: o recurso não existe.',
  409: 'ErroConflito → 409: conflito de estado (ex.: transição de status inválida, cadastro duplicado).',
  422: 'ErroRegraNegocio → 422: entrada válida, mas uma regra de negócio impediu a operação (ex.: estoque insuficiente).',
  500: 'Erro inesperado (não é erro de domínio).',
};
