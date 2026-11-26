/**
 * ═════════════════════════════════════════════════════════════════════════════
 * COMPOSITION ROOT
 * ═════════════════════════════════════════════════════════════════════════════
 * O ÚNICO arquivo que conhece todos os módulos. Aqui acontece a INJEÇÃO DE
 * DEPENDÊNCIAS manual:
 *   - escolhe as implementações (EventBus em memória ou RabbitMQ, gateway fake
 *     ou real, canal console ou WhatsApp...);
 *   - monta as PORTAS síncronas entre módulos (Catálogo→Produtores,
 *     Pedidos→Catálogo) como adaptadores explícitos;
 *   - registra as rotas HTTP e o tratador de erros;
 *   - liga a OBSERVABILIDADE sem que os módulos percebam: cada módulo recebe a
 *     sua "visão" do EventBus (decorator EventBusRastreado), as portas são
 *     envolvidas por rastrearPorta e cada módulo ganha um Diario para narrar
 *     suas decisões. Os módulos continuam sem conhecer o Rastreador.
 *
 * Como TODAS as ligações estão aqui, extrair um módulo como microsserviço é
 * trocar um adaptador neste arquivo — os módulos não mudam.
 */
import express, { type Express } from 'express';
import { criarRotasPainel, type ContaDemo } from './painel/rotasPainel';
import { EventBusEmMemoria } from './shared/events/EventBusEmMemoria';
import type { EventBus } from './shared/events/EventBus';
import { rastreamentoHttp } from './shared/http/rastreamentoHttp';
import { criarSegurancaHttp } from './shared/http/seguranca';
import { tratadorErros } from './shared/http/tratadorErros';
import { EventBusRastreado } from './shared/observabilidade/EventBusRastreado';
import { Rastreador } from './shared/observabilidade/Rastreador';
import { rastrearPorta } from './shared/observabilidade/rastrearPorta';
import { RelogioSistema, type Relogio } from './shared/relogio';

import * as moduloAutenticacao from './modules/autenticacao';
import * as moduloCatalogo from './modules/catalogo';
import type { ProdutoresApi } from './modules/catalogo';
import * as moduloLogistica from './modules/logistica';
import type { CalculadoraFrete } from './modules/logistica';
import * as moduloNotificacoes from './modules/notificacoes';
import type { CanalNotificacao } from './modules/notificacoes';
import * as moduloPagamentos from './modules/pagamentos';
import type { GatewayPagamento } from './modules/pagamentos';
import * as moduloPedidos from './modules/pedidos';
import type { CatalogoApi } from './modules/pedidos';
import * as moduloProdutores from './modules/produtores';
import * as moduloRelatorios from './modules/relatorios';

/** Manifestos de todos os módulos (para o painel e para o banner do servidor). */
export const MANIFESTOS = [
  moduloAutenticacao.manifesto,
  moduloProdutores.manifesto,
  moduloCatalogo.manifesto,
  moduloPedidos.manifesto,
  moduloPagamentos.manifesto,
  moduloLogistica.manifesto,
  moduloNotificacoes.manifesto,
  moduloRelatorios.manifesto,
];

/** Primeiro segmento da rota → módulo cuja camada HTTP a atende (usado só no log). */
const MODULO_POR_ROTA: Record<string, string> = {
  auth: 'autenticacao',
  produtores: 'produtores',
  produtos: 'catalogo',
  pedidos: 'pedidos',
  pagamentos: 'pagamentos',
  entregas: 'logistica',
  notificacoes: 'notificacoes',
  relatorios: 'relatorios',
};

export interface OpcoesAplicacao {
  relogio?: Relogio;
  eventBus?: EventBus;
  gatewayPagamento?: GatewayPagamento;
  canalNotificacao?: CanalNotificacao;
  calculadoraFrete?: CalculadoraFrete;
  segredoJwt?: string;
  expiracaoToken?: string | number;
  custoHash?: number;
  /** Recebe todos os registros de observabilidade (padrão: um novo, sem saída). */
  rastreador?: Rastreador;
  /** Monta o painel web em /painel (desenvolvimento/apresentação). */
  painel?: false | { contasDemo?: ContaDemo[] };
}

export function criarAplicacao(opcoes: OpcoesAplicacao = {}) {
  // ── Infraestrutura compartilhada ───────────────────────────────────────────
  const relogio = opcoes.relogio ?? new RelogioSistema();
  const eventBus = opcoes.eventBus ?? new EventBusEmMemoria(relogio);
  const rastreador = opcoes.rastreador ?? new Rastreador();
  // Cada módulo recebe o MESMO barramento, mas etiquetado com o próprio nome (Decorator).
  const barramentoDo = (modulo: string): EventBus => new EventBusRastreado(eventBus, rastreador, modulo);

  // ── Autenticação + segurança HTTP ──────────────────────────────────────────
  const autenticacao = moduloAutenticacao.criarModuloAutenticacao({
    segredoJwt: opcoes.segredoJwt ?? 'segredo-somente-para-desenvolvimento',
    expiracaoToken: opcoes.expiracaoToken,
    custoHash: opcoes.custoHash,
    relogio,
    diario: rastreador.diario('autenticacao'),
  });
  // A camada HTTP recebe só a FUNÇÃO validarToken (não conhece o algoritmo do JWT).
  const seguranca = criarSegurancaHttp((token) => autenticacao.validarToken(token));

  // ── Produtores ─────────────────────────────────────────────────────────────
  const produtores = moduloProdutores.criarModuloProdutores({
    eventBus: barramentoDo('produtores'),
    relogio,
    seguranca,
    diario: rastreador.diario('produtores'),
  });

  // ── PORTA Catálogo → Produtores (adaptador em memória, rastreado) ──────────
  const produtoresApi: ProdutoresApi = rastrearPorta(
    rastreador,
    { origem: 'catalogo', destino: 'produtores', porta: 'ProdutoresApi' },
    {
      async buscarPorUsuario(usuarioId: string) {
        const produtor = await produtores.servico.buscarPorUsuario(usuarioId);
        return produtor ? { produtorId: produtor.id, nome: produtor.nome } : null;
      },
    },
  );
  const catalogo = moduloCatalogo.criarModuloCatalogo({
    eventBus: barramentoDo('catalogo'),
    relogio,
    seguranca,
    produtores: produtoresApi,
    diario: rastreador.diario('catalogo'),
  });

  // ── PORTA Pedidos → Catálogo (adaptador em memória, rastreado) ─────────────
  // Fase 3: trocar por um ClienteRestCatalogo (HTTP + circuit breaker), sem mudar Pedidos.
  const catalogoApi: CatalogoApi = rastrearPorta(
    rastreador,
    { origem: 'pedidos', destino: 'catalogo', porta: 'CatalogoApi' },
    {
      consultarProduto: (produtoId: string) => catalogo.servico.consultarProduto(produtoId),
      reservarItens: (pedidoId: string, itens: Parameters<CatalogoApi['reservarItens']>[1]) =>
        catalogo.servico.reservarItens(pedidoId, [...itens]),
    },
  );
  const pedidos = moduloPedidos.criarModuloPedidos({
    eventBus: barramentoDo('pedidos'),
    relogio,
    seguranca,
    catalogo: catalogoApi,
    diario: rastreador.diario('pedidos'),
  });

  // ── Módulos que se comunicam SOMENTE por eventos ───────────────────────────
  const pagamentos = moduloPagamentos.criarModuloPagamentos({
    eventBus: barramentoDo('pagamentos'),
    relogio,
    seguranca,
    gateway: opcoes.gatewayPagamento,
    diario: rastreador.diario('pagamentos'),
  });
  const logistica = moduloLogistica.criarModuloLogistica({
    eventBus: barramentoDo('logistica'),
    relogio,
    seguranca,
    calculadoraFrete: opcoes.calculadoraFrete,
    diario: rastreador.diario('logistica'),
  });
  // Canal padrão: "envia" a mensagem para o log (o adaptador real seria e-mail/SMS/WhatsApp).
  const diarioNotificacoes = rastreador.diario('notificacoes');
  const canal =
    opcoes.canalNotificacao ??
    new moduloNotificacoes.CanalConsole((linha) =>
      diarioNotificacoes.registrar(`Mensagem enviada pelo canal "console": ${linha.trim().replace(/^✉\s*/, '')}`, {
        conceito: 'Adaptador de canal',
        nivel: 'sucesso',
      }),
    );
  const notificacoes = moduloNotificacoes.criarModuloNotificacoes({
    eventBus: barramentoDo('notificacoes'),
    relogio,
    seguranca,
    canal,
  });
  const relatorios = moduloRelatorios.criarModuloRelatorios({
    eventBus: barramentoDo('relatorios'),
    seguranca,
    diario: rastreador.diario('relatorios'),
  });

  // ── API REST ───────────────────────────────────────────────────────────────
  const app: Express = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  // Abre o fluxo rastreado (ID de correlação) de cada requisição de negócio.
  app.use(
    rastreamentoHttp(rastreador, {
      ignorar: (caminho) =>
        caminho === '/' || caminho.startsWith('/painel') || caminho === '/saude' || caminho === '/favicon.ico',
      moduloDaRota: (caminho) => MODULO_POR_ROTA[caminho.split('/')[1] ?? ''],
    }),
  );
  // Stateless: nenhuma sessão em memória → N instâncias atrás do load balancer.
  app.get('/saude', (_req, res) => {
    res.json({ status: 'ok', instante: relogio.agora().toISOString() });
  });
  for (const modulo of [autenticacao, produtores, catalogo, pedidos, pagamentos, logistica, notificacoes, relatorios]) {
    app.use(modulo.rotas);
  }
  if (opcoes.painel) {
    app.get('/', (_req, res) => res.redirect('/painel'));
    app.use(
      criarRotasPainel({
        rastreador,
        contasDemo: opcoes.painel.contasDemo,
        modulos: MANIFESTOS,
        estado: async () => ({ produtos: await catalogo.servico.listarProdutos() }),
      }),
    );
  }
  app.use((_req, res) => {
    res.status(404).json({ erro: { codigo: 'ROTA_NAO_ENCONTRADA', mensagem: 'Rota não encontrada' } });
  });
  app.use(tratadorErros);

  return {
    app,
    eventBus,
    relogio,
    rastreador,
    modulos: { autenticacao, produtores, catalogo, pedidos, pagamentos, logistica, notificacoes, relatorios },
  };
}

export type Aplicacao = ReturnType<typeof criarAplicacao>;
