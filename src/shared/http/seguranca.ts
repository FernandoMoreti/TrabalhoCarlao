import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ErroAcessoNegado, ErroNaoAutenticado } from '../erros';
import type { Perfil } from '../perfil';

/** Identidade extraída de um token válido. */
export interface UsuarioAutenticado {
  usuarioId: string;
  email: string;
  perfil: Perfil;
}

/**
 * Função que valida um token e devolve a identidade (ou lança ErroNaoAutenticado).
 *
 * A camada HTTP recebe APENAS esta função, injetada pelo Composition Root.
 * Ela não conhece o algoritmo de assinatura (HS256), nem o segredo:
 * a conascência de ALGORITMO fica confinada ao TokenService do módulo
 * de autenticação (ver autenticacao/application/TokenService.ts).
 */
export type ValidadorToken = (token: string) => UsuarioAutenticado;

export interface RequisicaoAutenticada extends Request {
  usuario?: UsuarioAutenticado;
}

export interface SegurancaHttp {
  /** Exige um Bearer token válido. */
  autenticar: RequestHandler;
  /** Exige token válido E um dos perfis informados. */
  exigirPerfil: (...perfis: Perfil[]) => RequestHandler[];
}

export function criarSegurancaHttp(validarToken: ValidadorToken): SegurancaHttp {
  const autenticar: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    try {
      const cabecalho = req.header('authorization') ?? '';
      const [esquema, token] = cabecalho.split(' ');
      if (esquema !== 'Bearer' || !token) {
        throw new ErroNaoAutenticado('Token ausente. Use o cabeçalho "Authorization: Bearer <token>".');
      }
      (req as RequisicaoAutenticada).usuario = validarToken(token);
      next();
    } catch (erro) {
      next(erro);
    }
  };

  const exigirPerfil = (...perfis: Perfil[]): RequestHandler[] => [
    autenticar,
    (req: Request, _res: Response, next: NextFunction) => {
      const usuario = (req as RequisicaoAutenticada).usuario;
      if (!usuario || !perfis.includes(usuario.perfil)) {
        next(new ErroAcessoNegado(`Acesso permitido somente para: ${perfis.join(', ')}`));
        return;
      }
      next();
    },
  ];

  return { autenticar, exigirPerfil };
}

/** Lê o usuário autenticado da requisição (falha se a rota não passou pelo middleware). */
export function usuarioDe(req: Request): UsuarioAutenticado {
  const usuario = (req as RequisicaoAutenticada).usuario;
  if (!usuario) throw new ErroNaoAutenticado('Requisição não autenticada');
  return usuario;
}
