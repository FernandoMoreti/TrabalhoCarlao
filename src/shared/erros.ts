import type { ZodError } from 'zod';

/**
 * Erros de domínio compartilhados.
 *
 * Os erros NÃO conhecem HTTP: o mapeamento erro → status fica em um único
 * lugar (shared/http/tratadorErros.ts). Assim o domínio continua independente
 * de framework, e a regra "qual status para qual erro" não se espalha.
 */
export abstract class ErroDominio extends Error {
  abstract readonly codigo: string;

  constructor(
    mensagem: string,
    readonly detalhes?: unknown,
  ) {
    super(mensagem);
    this.name = new.target.name;
  }
}

/** Entrada inválida (DTO fora do formato). → HTTP 400 */
export class ErroValidacao extends ErroDominio {
  readonly codigo: string = 'VALIDACAO';

  static deZod(erro: ZodError, contexto = 'Dados inválidos'): ErroValidacao {
    const problemas = erro.issues.map((i) => ({
      campo: i.path.join('.') || '(raiz)',
      mensagem: i.message,
    }));
    return new ErroValidacao(contexto, problemas);
  }
}

/** Sem credenciais ou token inválido/adulterado. → HTTP 401 */
export class ErroNaoAutenticado extends ErroDominio {
  readonly codigo: string = 'NAO_AUTENTICADO';
}

/** Autenticado, mas sem permissão. → HTTP 403 */
export class ErroAcessoNegado extends ErroDominio {
  readonly codigo: string = 'ACESSO_NEGADO';
}

/** Recurso inexistente. → HTTP 404 */
export class ErroNaoEncontrado extends ErroDominio {
  readonly codigo: string = 'NAO_ENCONTRADO';
}

/** Conflito com o estado atual (duplicidade, transição inválida). → HTTP 409 */
export class ErroConflito extends ErroDominio {
  readonly codigo: string = 'CONFLITO';
}

/** Regra de negócio violada (ex.: estoque insuficiente). → HTTP 422 */
export class ErroRegraNegocio extends ErroDominio {
  readonly codigo: string = 'REGRA_DE_NEGOCIO';
}

/**
 * Evento publicado fora do contrato (schema Zod).
 * É um erro de INTEGRAÇÃO, detectado na origem (quem publica), e não no consumidor.
 */
export class ErroContratoEvento extends ErroDominio {
  readonly codigo: string = 'CONTRATO_DE_EVENTO';
}
