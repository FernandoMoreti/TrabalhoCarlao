/**
 * API PÚBLICA do módulo Autenticação.
 * É o ÚNICO arquivo deste módulo que pode ser importado de fora (pelo Composition Root).
 * Tudo que não está exportado aqui é detalhe interno e pode ser reescrito livremente.
 */
import type { Router } from 'express';
import type { UsuarioAutenticado } from '../../shared/http/seguranca';
import type { Diario } from '../../shared/observabilidade/Rastreador';
import { RelogioSistema, type Relogio } from '../../shared/relogio';
import { AutenticacaoService } from './application/AutenticacaoService';
import { TokenService } from './application/TokenService';
import { criarRotasAutenticacao } from './http/rotasAutenticacao';
import { HasherBcrypt } from './infra/HasherBcrypt';
import { UsuarioRepositorioEmMemoria } from './infra/UsuarioRepositorio';

export type { AutenticacaoService, RegistrarUsuarioRequest, ResultadoLogin } from './application/AutenticacaoService';
export { TokenService } from './application/TokenService';
export type { UsuarioPublico } from './domain/Usuario';
export { manifesto } from './manifesto';

export interface DependenciasAutenticacao {
  segredoJwt: string;
  expiracaoToken?: string | number;
  custoHash?: number;
  relogio?: Relogio;
  /** Narrador das decisões de negócio (injetado pelo Composition Root; mudo por padrão). */
  diario?: Diario;
}

export interface ModuloAutenticacao {
  servico: AutenticacaoService;
  rotas: Router;
  validarToken: (token: string) => UsuarioAutenticado;
}

export function criarModuloAutenticacao(deps: DependenciasAutenticacao): ModuloAutenticacao {
  const tokens = new TokenService(deps.segredoJwt, (deps.expiracaoToken ?? '1h') as never);
  const servico = new AutenticacaoService(
    new UsuarioRepositorioEmMemoria(),
    new HasherBcrypt(deps.custoHash ?? 10),
    tokens,
    deps.relogio ?? new RelogioSistema(),
    deps.diario,
  );
  return {
    servico,
    rotas: criarRotasAutenticacao(servico),
    validarToken: (token) => servico.validarToken(token),
  };
}
