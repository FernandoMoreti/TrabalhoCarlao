/**
 * API PÚBLICA do módulo Notificações.
 */
import type { Router } from 'express';
import type { EventBus } from '../../shared/events/EventBus';
import type { SegurancaHttp } from '../../shared/http/seguranca';
import type { Relogio } from '../../shared/relogio';
import { registrarConsumidoresNotificacoes } from './application/consumidores';
import { NotificacaoService } from './application/NotificacaoService';
import type { CanalNotificacao } from './domain/CanalNotificacao';
import { criarRotasNotificacoes } from './http/rotasNotificacoes';
import { CanalConsole } from './infra/CanalConsole';
import { NotificacaoRepositorioEmMemoria } from './infra/NotificacaoRepositorio';

export type { NotificacaoService } from './application/NotificacaoService';
export type { CanalNotificacao, Mensagem, Notificacao } from './domain/CanalNotificacao';
export { CanalConsole } from './infra/CanalConsole';
export { manifesto } from './manifesto';

export interface DependenciasNotificacoes {
  eventBus: EventBus;
  relogio: Relogio;
  seguranca: SegurancaHttp;
  canal?: CanalNotificacao;
}

export interface ModuloNotificacoes {
  servico: NotificacaoService;
  rotas: Router;
}

export function criarModuloNotificacoes(deps: DependenciasNotificacoes): ModuloNotificacoes {
  const servico = new NotificacaoService(deps.canal ?? new CanalConsole(), new NotificacaoRepositorioEmMemoria(), deps.relogio);
  registrarConsumidoresNotificacoes(deps.eventBus, servico);
  return { servico, rotas: criarRotasNotificacoes(servico, deps.seguranca) };
}
