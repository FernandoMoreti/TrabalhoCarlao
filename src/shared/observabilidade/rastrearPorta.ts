import { performance } from 'node:perf_hooks';
import { contextoAtual, executarNoContexto, novoIdCorrelacao } from './contexto';
import { EXPLICACOES_ETAPAS } from './explicacoes';
import type { Rastreador } from './Rastreador';
import { sanitizar } from './sanitizar';

/**
 * Envolve uma PORTA síncrona (ex.: CatalogoApi) num Proxy que registra cada
 * chamada: quem chamou, quem respondeu, argumentos, retorno e tempo.
 *
 * É aqui que a dependência síncrona fica VISÍVEL na apresentação: enquanto a
 * porta não responde, o módulo chamador espera (acoplamento temporal). É
 * exatamente o Ce = 1 de Pedidos e de Catálogo na tabela Ca/Ce/I.
 */
export function rastrearPorta<T extends object>(
  rastreador: Rastreador,
  descricao: { origem: string; destino: string; porta: string },
  api: T,
): T {
  const metodos = Object.keys(api).filter((chave) => typeof (api as Record<string, unknown>)[chave] === 'function');
  rastreador.registrarPorta({ ...descricao, metodos });

  return new Proxy(api, {
    get(alvo, propriedade, receptor) {
      const valor = Reflect.get(alvo, propriedade, receptor);
      if (typeof valor !== 'function' || typeof propriedade !== 'string') return valor;

      return async (...argumentos: unknown[]) => {
        const externo = contextoAtual() ?? { correlacaoId: novoIdCorrelacao(), profundidade: 0 };
        const assinatura = `${descricao.porta}.${propriedade}`;
        rastreador.registrar({
          tipo: 'porta-chamada',
          modulo: descricao.origem,
          destino: descricao.destino,
          titulo: `${assinatura}(${resumirArgumentos(argumentos)})`,
          explicacao: EXPLICACOES_ETAPAS.porta,
          conceito: 'Porta síncrona',
          detalhes: { argumentos: sanitizar(argumentos) },
          correlacaoId: externo.correlacaoId,
          profundidade: externo.profundidade,
        });

        // Dentro da porta, quem executa é o módulo DESTINO (um nível abaixo, para indentar).
        const interno = { ...externo, modulo: descricao.destino, profundidade: externo.profundidade + 1 };
        const inicio = performance.now();
        try {
          const resultado = await executarNoContexto(interno, () =>
            (valor as (...a: unknown[]) => unknown).apply(alvo, argumentos),
          );
          rastreador.registrar({
            tipo: 'porta-retorno',
            modulo: descricao.destino,
            destino: descricao.origem,
            titulo: `${assinatura} respondeu: ${resumirRetorno(resultado)}`,
            detalhes: { retorno: sanitizar(resultado) },
            duracaoMs: performance.now() - inicio,
            correlacaoId: externo.correlacaoId,
            profundidade: externo.profundidade,
            nivel: 'sucesso',
          });
          return resultado;
        } catch (erro) {
          rastreador.registrar({
            tipo: 'porta-retorno',
            modulo: descricao.destino,
            destino: descricao.origem,
            titulo: `${assinatura} lançou ${erro instanceof Error ? `${erro.constructor.name}: ${erro.message}` : String(erro)}`,
            explicacao: 'O erro atravessa a porta de volta para o chamador, que desiste da operação (nada foi salvo).',
            duracaoMs: performance.now() - inicio,
            correlacaoId: externo.correlacaoId,
            profundidade: externo.profundidade,
            nivel: 'erro',
          });
          throw erro;
        }
      };
    },
  });
}

function resumirArgumentos(argumentos: unknown[]): string {
  return argumentos
    .map((a) => {
      if (typeof a === 'string') return `"${a.length > 12 ? `${a.slice(0, 8)}…` : a}"`;
      if (Array.isArray(a)) return `[${a.length} ${a.length === 1 ? 'item' : 'itens'}]`;
      if (a && typeof a === 'object') return '{…}';
      return String(a);
    })
    .join(', ');
}

function resumirRetorno(resultado: unknown): string {
  if (resultado === undefined) return 'ok (sem retorno)';
  if (resultado === null) return 'null (não encontrado)';
  if (Array.isArray(resultado)) return `${resultado.length} itens`;
  if (typeof resultado === 'object') {
    const r = resultado as Record<string, unknown>;
    if (typeof r.nome === 'string' && typeof r.preco === 'number') {
      return `${r.nome} · R$ ${r.preco.toFixed(2).replace('.', ',')}/${String(r.unidade ?? '')} · disponível ${String(r.estoqueDisponivel ?? '?')}`;
    }
    if (typeof r.nome === 'string') return String(r.nome);
    return '{…}';
  }
  return String(resultado);
}
