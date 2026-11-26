/**
 * API PÚBLICA do módulo Produtores.
 * Único ponto de entrada; outros módulos NUNCA importam este arquivo diretamente —
 * quem precisa de produtores (Catálogo) recebe uma PORTA montada no Composition Root.
 */
import type { Router } from 'express';
import type { EventBus } from '../../shared/events/EventBus';
import type { SegurancaHttp } from '../../shared/http/seguranca';
import type { Diario } from '../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../shared/relogio';
import { ProdutorService } from './application/ProdutorService';
import { criarRotasProdutores } from './http/rotasProdutores';
import { ProdutorRepositorioEmMemoria } from './infra/ProdutorRepositorio';

export type { CadastrarProdutorRequest, ProdutorService } from './application/ProdutorService';
export type { Produtor } from './domain/Produtor';
export { manifesto } from './manifesto';

export interface DependenciasProdutores {
  eventBus: EventBus;
  relogio: Relogio;
  seguranca: SegurancaHttp;
  /** Narrador das decisões de negócio (injetado pelo Composition Root; mudo por padrão). */
  diario?: Diario;
}

export interface ModuloProdutores {
  servico: ProdutorService;
  rotas: Router;
}

export function criarModuloProdutores(deps: DependenciasProdutores): ModuloProdutores {
  const servico = new ProdutorService(new ProdutorRepositorioEmMemoria(), deps.eventBus, deps.relogio, deps.diario);
  return { servico, rotas: criarRotasProdutores(servico, deps.seguranca) };
}
