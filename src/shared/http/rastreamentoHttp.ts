import { performance } from 'node:perf_hooks';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { executarNoContexto, novoIdCorrelacao, type ContextoRastreamento } from '../observabilidade/contexto';
import { EXPLICACOES_ETAPAS, EXPLICACOES_STATUS } from '../observabilidade/explicacoes';
import type { Rastreador } from '../observabilidade/Rastreador';
import { sanitizar } from '../observabilidade/sanitizar';
import type { RequisicaoAutenticada } from './seguranca';

export interface OpcoesRastreamentoHttp {
  /** Caminhos que não geram log (ex.: o próprio painel e o health check). */
  ignorar?: (caminho: string) => boolean;
  /** Qual módulo atende cada rota (informado pelo Composition Root). */
  moduloDaRota?: (caminho: string) => string | undefined;
}

const ID_VALIDO = /^[A-Za-z0-9_-]{1,36}$/;

/**
 * Middleware que ABRE o fluxo: gera (ou aceita via cabeçalho X-Correlacao-Id) o
 * ID de correlação, registra a entrada e a saída da requisição e devolve o ID
 * no cabeçalho da resposta. Tudo o que acontecer depois — portas, eventos e
 * consumidores — herda esse ID pelo contexto assíncrono.
 *
 * Deve ser registrado DEPOIS do express.json (o corpo já está lido).
 */
export function rastreamentoHttp(rastreador: Rastreador, opcoes: OpcoesRastreamentoHttp = {}): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (opcoes.ignorar?.(req.path)) {
      next();
      return;
    }
    const recebido = req.header('x-correlacao-id');
    const correlacaoId = recebido && ID_VALIDO.test(recebido) ? recebido : novoIdCorrelacao();
    const modulo = opcoes.moduloDaRota?.(req.path);
    const contexto: ContextoRastreamento = { correlacaoId, profundidade: 0, modulo };
    res.setHeader('X-Correlacao-Id', correlacaoId);

    const inicio = performance.now();
    let saidaRegistrada = false;
    let corpoResposta: unknown;

    const registrarSaida = () => {
      if (saidaRegistrada) return;
      saidaRegistrada = true;
      const usuario = (req as RequisicaoAutenticada).usuario;
      const status = res.statusCode;
      const erro = (corpoResposta as { erro?: { codigo?: string; mensagem?: string } } | undefined)?.erro;
      rastreador.registrar({
        tipo: 'http-saida',
        modulo: 'http',
        destino: modulo,
        titulo: erro ? `${status} ${erro.codigo ?? ''} — ${erro.mensagem ?? ''}` : `${status} ${textoStatus(status)}`,
        explicacao: status >= 400 ? EXPLICACOES_STATUS[status] : undefined,
        detalhes: {
          metodo: req.method,
          rota: req.originalUrl,
          usuario: usuario ? `${usuario.email} (${usuario.perfil})` : 'anônimo',
          resposta: sanitizar(corpoResposta),
        },
        status,
        duracaoMs: performance.now() - inicio,
        correlacaoId,
        profundidade: 0,
        nivel: status >= 500 ? 'erro' : status >= 400 ? 'aviso' : 'sucesso',
      });
    };

    // A saída é registrada no instante em que a resposta é PRODUZIDA (res.json) —
    // antes da cascata assíncrona de eventos, exatamente como o cliente a percebe.
    const jsonOriginal = res.json.bind(res);
    res.json = (corpo: unknown) => {
      corpoResposta = corpo;
      registrarSaida();
      return jsonOriginal(corpo);
    };
    res.on('finish', registrarSaida); // respostas que não passam por res.json

    executarNoContexto(contexto, () => {
      rastreador.registrar({
        tipo: 'http-entrada',
        modulo: 'http',
        destino: modulo,
        titulo: `${req.method} ${req.originalUrl}`,
        explicacao: EXPLICACOES_ETAPAS.http,
        detalhes: {
          corpo: req.body && Object.keys(req.body as object).length > 0 ? sanitizar(req.body) : undefined,
          autorizacao: req.header('authorization') ? 'Bearer <token JWT>' : 'ausente',
        },
        correlacaoId,
        profundidade: 0,
      });
      next();
    });
  };
}

function textoStatus(status: number): string {
  const textos: Record<number, string> = { 200: 'OK', 201: 'Created', 204: 'No Content' };
  return textos[status] ?? '';
}
