/**
 * API PÚBLICA do módulo Pedidos.
 */
import type { Router } from 'express';
import type { EventBus } from '../../shared/events/EventBus';
import type { SegurancaHttp } from '../../shared/http/seguranca';
import type { Diario } from '../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../shared/relogio';
import { registrarConsumidoresPedidos } from './application/consumidores';
import { PedidoService } from './application/PedidoService';
import type { CatalogoApi } from './application/portas';
import { criarRotasPedidos } from './http/rotasPedidos';
import { PedidoRepositorioEmMemoria } from './infra/PedidoRepositorio';

export type { PedidoService } from './application/PedidoService';
export type { CatalogoApi, ProdutoCatalogo } from './application/portas';
export { CriarPedidoRequest, MetodoPagamento } from './domain/CriarPedidoRequest';
export { ErroTransicaoInvalida, Pedido } from './domain/Pedido';
export { StatusPedido, TRANSICOES_PERMITIDAS } from './domain/StatusPedido';
export { manifesto } from './manifesto';

export interface DependenciasPedidos {
  eventBus: EventBus;
  relogio: Relogio;
  seguranca: SegurancaHttp;
  /** Porta síncrona para o Catálogo (injetada pelo Composition Root). */
  catalogo: CatalogoApi;
  /** Narrador das decisões de negócio (injetado pelo Composition Root; mudo por padrão). */
  diario?: Diario;
}

export interface ModuloPedidos {
  servico: PedidoService;
  rotas: Router;
}

export function criarModuloPedidos(deps: DependenciasPedidos): ModuloPedidos {
  const servico = new PedidoService(new PedidoRepositorioEmMemoria(), deps.catalogo, deps.eventBus, deps.relogio, deps.diario);
  registrarConsumidoresPedidos(deps.eventBus, servico);
  return { servico, rotas: criarRotasPedidos(servico, deps.seguranca) };
}
