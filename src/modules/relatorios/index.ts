/**
 * API PÚBLICA do módulo Relatórios.
 */
import type { Router } from 'express';
import type { EventBus } from '../../shared/events/EventBus';
import type { SegurancaHttp } from '../../shared/http/seguranca';
import type { Diario } from '../../shared/observabilidade/Rastreador';
import { registrarConsumidoresRelatorios } from './application/consumidores';
import { RelatoriosService } from './application/RelatoriosService';
import { criarRotasRelatorios } from './http/rotasRelatorios';
import { RelatorioRepositorioEmMemoria } from './infra/RelatorioRepositorio';

export type { RelatoriosService } from './application/RelatoriosService';
export type { ProdutoMaisVendido, VendasPorProdutor } from './domain/ProjecaoVendas';
export { manifesto } from './manifesto';

export interface DependenciasRelatorios {
  eventBus: EventBus;
  seguranca: SegurancaHttp;
  /** Narrador das decisões de negócio (injetado pelo Composition Root; mudo por padrão). */
  diario?: Diario;
}

export interface ModuloRelatorios {
  servico: RelatoriosService;
  rotas: Router;
}

export function criarModuloRelatorios(deps: DependenciasRelatorios): ModuloRelatorios {
  const servico = new RelatoriosService(new RelatorioRepositorioEmMemoria(), deps.diario);
  registrarConsumidoresRelatorios(deps.eventBus, servico);
  return { servico, rotas: criarRotasRelatorios(servico, deps.seguranca) };
}
