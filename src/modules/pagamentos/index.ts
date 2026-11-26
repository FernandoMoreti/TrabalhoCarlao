/**
 * API PÚBLICA do módulo Pagamentos.
 * Candidato natural à extração como microsserviço (fase 3): só se comunica
 * por eventos, tem dados próprios e exige segurança/auditoria mais rígidas.
 */
import type { Router } from 'express';
import type { EventBus } from '../../shared/events/EventBus';
import type { SegurancaHttp } from '../../shared/http/seguranca';
import type { Diario } from '../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../shared/relogio';
import { registrarConsumidoresPagamentos } from './application/consumidores';
import { PagamentoService } from './application/PagamentoService';
import type { GatewayPagamento } from './domain/GatewayPagamento';
import { criarRotasPagamentos } from './http/rotasPagamentos';
import { GatewayPagamentoFake } from './infra/GatewayPagamentoFake';
import { PagamentoRepositorioEmMemoria } from './infra/PagamentoRepositorio';

export type { PagamentoService } from './application/PagamentoService';
export type { CobrancaRequest, GatewayPagamento, ResultadoCobranca } from './domain/GatewayPagamento';
export { StatusPagamento, TAXA_PLATAFORMA, calcularRepasses, type Pagamento, type Repasse } from './domain/Pagamento';
export { GatewayPagamentoFake } from './infra/GatewayPagamentoFake';
export { manifesto } from './manifesto';

export interface DependenciasPagamentos {
  eventBus: EventBus;
  relogio: Relogio;
  seguranca: SegurancaHttp;
  gateway?: GatewayPagamento;
  /** Narrador das decisões de negócio (injetado pelo Composition Root; mudo por padrão). */
  diario?: Diario;
}

export interface ModuloPagamentos {
  servico: PagamentoService;
  rotas: Router;
}

export function criarModuloPagamentos(deps: DependenciasPagamentos): ModuloPagamentos {
  const servico = new PagamentoService(
    new PagamentoRepositorioEmMemoria(),
    deps.gateway ?? new GatewayPagamentoFake(),
    deps.eventBus,
    deps.relogio,
    deps.diario,
  );
  registrarConsumidoresPagamentos(deps.eventBus, servico);
  return { servico, rotas: criarRotasPagamentos(servico, deps.seguranca) };
}
