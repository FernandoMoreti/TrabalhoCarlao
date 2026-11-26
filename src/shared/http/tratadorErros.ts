import type { ErrorRequestHandler } from 'express';
import {
  ErroAcessoNegado,
  ErroConflito,
  ErroDominio,
  ErroNaoAutenticado,
  ErroNaoEncontrado,
  ErroRegraNegocio,
  ErroValidacao,
} from '../erros';

/**
 * Tabela ÚNICA de mapeamento erro de domínio → status HTTP.
 * A ordem importa: subclasses (ex.: ErroTransicaoInvalida extends ErroConflito)
 * herdam o status da classe-base.
 */
const STATUS_POR_ERRO: ReadonlyArray<[new (...args: never[]) => ErroDominio, number]> = [
  [ErroValidacao, 400],
  [ErroNaoAutenticado, 401],
  [ErroAcessoNegado, 403],
  [ErroNaoEncontrado, 404],
  [ErroConflito, 409],
  [ErroRegraNegocio, 422],
];

export function statusHttpDe(erro: unknown): number {
  for (const [Classe, status] of STATUS_POR_ERRO) {
    if (erro instanceof Classe) return status;
  }
  return 500;
}

export const tratadorErros: ErrorRequestHandler = (erro, _req, res, _next) => {
  // JSON malformado no corpo (lançado pelo express.json)
  if (erro && typeof erro === 'object' && (erro as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ erro: { codigo: 'JSON_INVALIDO', mensagem: 'Corpo da requisição não é um JSON válido' } });
    return;
  }

  const status = statusHttpDe(erro);
  if (erro instanceof ErroDominio && status !== 500) {
    res.status(status).json({ erro: { codigo: erro.codigo, mensagem: erro.message, detalhes: erro.detalhes } });
    return;
  }

  console.error('[HTTP] erro inesperado:', erro);
  res.status(500).json({ erro: { codigo: 'ERRO_INTERNO', mensagem: 'Erro interno inesperado' } });
};
