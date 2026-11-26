/**
 * API PÚBLICA do módulo Logística.
 */
import type { Router } from 'express';
import type { EventBus } from '../../shared/events/EventBus';
import type { SegurancaHttp } from '../../shared/http/seguranca';
import type { Diario } from '../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../shared/relogio';
import { registrarConsumidoresLogistica } from './application/consumidores';
import { LogisticaService } from './application/LogisticaService';
import type { CalculadoraFrete } from './domain/CalculadoraFrete';
import { CalculadoraFreteRegional } from './domain/CalculadoraFreteRegional';
import { criarRotasLogistica } from './http/rotasLogistica';
import { EntregaRepositorioEmMemoria } from './infra/EntregaRepositorio';

export type { LogisticaService } from './application/LogisticaService';
export type { CalculadoraFrete, CotacaoFrete, SolicitacaoFrete } from './domain/CalculadoraFrete';
export { CalculadoraFreteRegional } from './domain/CalculadoraFreteRegional';
export type { Entrega } from './domain/Entrega';
export { manifesto } from './manifesto';

export interface DependenciasLogistica {
  eventBus: EventBus;
  relogio: Relogio;
  seguranca: SegurancaHttp;
  calculadoraFrete?: CalculadoraFrete;
  /** Narrador das decisões de negócio (injetado pelo Composition Root; mudo por padrão). */
  diario?: Diario;
}

export interface ModuloLogistica {
  servico: LogisticaService;
  rotas: Router;
}

export function criarModuloLogistica(deps: DependenciasLogistica): ModuloLogistica {
  const servico = new LogisticaService(
    new EntregaRepositorioEmMemoria(),
    deps.calculadoraFrete ?? new CalculadoraFreteRegional(),
    deps.eventBus,
    deps.relogio,
    deps.diario,
  );
  registrarConsumidoresLogistica(deps.eventBus, servico);
  return { servico, rotas: criarRotasLogistica(servico, deps.seguranca) };
}
