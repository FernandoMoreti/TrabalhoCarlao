/**
 * API PÚBLICA do módulo Catálogo.
 */
import type { Router } from 'express';
import type { EventBus } from '../../shared/events/EventBus';
import type { SegurancaHttp } from '../../shared/http/seguranca';
import type { Diario } from '../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../shared/relogio';
import { CatalogoService } from './application/CatalogoService';
import { registrarConsumidoresCatalogo } from './application/consumidores';
import type { ProdutoresApi } from './application/portas';
import { criarRotasCatalogo } from './http/rotasCatalogo';
import { ProdutoRepositorioEmMemoria } from './infra/ProdutoRepositorio';

export type { CadastrarProdutoRequest, CatalogoService, ItemReserva, ProdutoResumo } from './application/CatalogoService';
export type { ProdutoresApi, ProdutorResumo } from './application/portas';
export { PRAZO_RESERVA_MINUTOS } from './domain/Produto';
export { UnidadeMedida } from './domain/UnidadeMedida';
export { ErroEstoqueInsuficiente } from './domain/errosCatalogo';
export { manifesto } from './manifesto';

export interface DependenciasCatalogo {
  eventBus: EventBus;
  relogio: Relogio;
  seguranca: SegurancaHttp;
  /** Porta síncrona para o módulo Produtores (injetada pelo Composition Root). */
  produtores: ProdutoresApi;
  /** Narrador das decisões de negócio (injetado pelo Composition Root; mudo por padrão). */
  diario?: Diario;
}

export interface ModuloCatalogo {
  servico: CatalogoService;
  rotas: Router;
}

export function criarModuloCatalogo(deps: DependenciasCatalogo): ModuloCatalogo {
  const servico = new CatalogoService(new ProdutoRepositorioEmMemoria(), deps.produtores, deps.relogio, deps.diario);
  registrarConsumidoresCatalogo(deps.eventBus, servico);
  return { servico, rotas: criarRotasCatalogo(servico, deps.seguranca) };
}
