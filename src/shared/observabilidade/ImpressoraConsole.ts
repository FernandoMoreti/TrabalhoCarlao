import { EXPLICACOES_ETAPAS } from './explicacoes';
import { horaCompleta } from './formatacao';
import type { Rastreador, Registro } from './Rastreador';

/**
 * Impressora de terminal DIDÁTICA: transforma cada registro do Rastreador em
 * linhas coloridas, indentadas pela cadeia causal (requisição → evento →
 * evento em cascata), com a explicação do conceito demonstrado.
 *
 *   12:00:01.003 3f2a1b9c │ 📣 PEDIDOS       publicou PedidoCriado v1 #e5f6a7b8  [Broker]
 *                         │      ↳ o broker vai entregar para: pagamentos, notificacoes
 *   12:00:01.005 3f2a1b9c │    📥 PAGAMENTOS  recebeu PedidoCriado #e5f6a7b8
 */

export interface OpcoesImpressora {
  escrever?: (linha: string) => void;
  /** Cores ANSI (padrão: só quando a saída é um terminal; NO_COLOR desliga, FORCE_COLOR liga). */
  cores?: boolean;
  /** Mostrar o payload dos eventos e o corpo das requisições (padrão: true). */
  payloads?: boolean;
  /** 'completo': explica cada conceito uma vez POR FLUXO · 'nenhum': só os fatos. */
  explicacoes?: 'completo' | 'nenhum';
  /** Largura máxima dos JSONs resumidos. */
  larguraJson?: number;
}

type Estilo = (texto: string) => string;

const ESTILO_MODULO: Record<string, { icone: string; cor: number }> = {
  http: { icone: '🌐', cor: 15 },
  sistema: { icone: '⚙️ ', cor: 245 },
  autenticacao: { icone: '🔐', cor: 250 },
  produtores: { icone: '👨‍🌾', cor: 113 },
  catalogo: { icone: '📦', cor: 221 },
  pedidos: { icone: '🛒', cor: 81 },
  pagamentos: { icone: '💳', cor: 213 },
  logistica: { icone: '🚚', cor: 75 },
  notificacoes: { icone: '✉️ ', cor: 189 },
  relatorios: { icone: '📊', cor: 150 },
};

export class ImpressoraConsole {
  private readonly escrever: (linha: string) => void;
  private readonly cores: boolean;
  private readonly payloads: boolean;
  private readonly explicacoes: 'completo' | 'nenhum';
  private readonly larguraJson: number;
  /** Explicações já mostradas em cada fluxo (para não repetir dentro do mesmo fluxo). */
  private readonly jaExplicado = new Map<string, Set<string>>();

  constructor(opcoes: OpcoesImpressora = {}) {
    this.escrever = opcoes.escrever ?? ((linha) => process.stdout.write(`${linha}\n`));
    this.cores =
      opcoes.cores ?? (process.env.NO_COLOR ? false : Boolean(process.env.FORCE_COLOR) || Boolean(process.stdout.isTTY));
    this.payloads = opcoes.payloads ?? true;
    this.explicacoes = opcoes.explicacoes ?? 'completo';
    this.larguraJson = opcoes.larguraJson ?? 150;
  }

  /** Liga a impressora ao rastreador; devolve a função para desligar. */
  conectar(rastreador: Rastreador): () => void {
    return rastreador.ouvir((registro) => this.imprimir(registro));
  }

  // ── Estilos ANSI ────────────────────────────────────────────────────────────
  private ansi = (codigo: string): Estilo => (texto) => (this.cores ? `\x1b[${codigo}m${texto}\x1b[0m` : texto);
  private cor256 = (n: number): Estilo => this.ansi(`38;5;${n}`);
  private fraco = this.ansi('2');
  private negrito = this.ansi('1');
  private verde = this.ansi('32');
  private vermelho = this.ansi('31');
  private amarelo = this.ansi('33');
  private ciano = this.ansi('36');
  private magenta = this.ansi('35');

  private rotuloModulo(modulo: string, largura = 12): string {
    const estilo = ESTILO_MODULO[modulo] ?? { icone: '•', cor: 250 };
    return `${estilo.icone} ${this.negrito(this.cor256(estilo.cor)(modulo.toUpperCase().padEnd(largura)))}`;
  }

  private nomeModulo(modulo: string): string {
    const estilo = ESTILO_MODULO[modulo] ?? { icone: '•', cor: 250 };
    return this.negrito(this.cor256(estilo.cor)(modulo));
  }

  private selo(conceito?: string): string {
    return conceito ? `  ${this.magenta(`[${conceito}]`)}` : '';
  }

  // ── Impressão ───────────────────────────────────────────────────────────────
  imprimir(r: Registro): void {
    const hora = horaCompleta(new Date(r.instante));
    const correlacao = (r.correlacaoId ?? '--------').padEnd(8);
    const prefixo = `${this.fraco(hora)} ${this.fraco(correlacao)} ${this.fraco('│')} `;
    const recuo = '   '.repeat(r.profundidade);
    const continuacao = `${' '.repeat(12)} ${' '.repeat(8)} ${this.fraco('│')} ${recuo}      `;
    const linha = (texto: string) => this.escrever(`${prefixo}${recuo}${texto}`);
    const extra = (texto: string) => this.escrever(`${continuacao}${texto}`);
    const tempo = r.duracaoMs !== undefined ? this.fraco(` em ${formatarMs(r.duracaoMs)}`) : '';
    const idEvento = r.evento ? this.fraco(` #${r.evento.id.slice(0, 8)}`) : '';

    switch (r.tipo) {
      case 'http-entrada': {
        this.escrever('');
        this.escrever(this.fraco('━'.repeat(110)));
        const destino = r.destino ? `  →  camada HTTP do módulo ${this.nomeModulo(r.destino)}` : '';
        linha(`${this.rotuloModulo('http')} ${this.negrito(this.ciano(`▶ ${r.titulo}`))}${destino}`);
        const d = r.detalhes as { corpo?: unknown; autorizacao?: string } | undefined;
        extra(this.fraco(`autorização: ${d?.autorizacao ?? 'ausente'}`));
        if (this.payloads && d?.corpo !== undefined) extra(`${this.fraco('corpo:')} ${this.json(d.corpo)}`);
        break;
      }
      case 'fluxo-iniciado':
        this.escrever('');
        this.escrever(this.fraco('━'.repeat(110)));
        linha(`${this.rotuloModulo('sistema')} ${this.negrito(this.ciano(`▶ ${r.titulo}`))}`);
        break;
      case 'http-saida': {
        const ok = (r.status ?? 500) < 400;
        const cor = ok ? this.verde : (r.status ?? 500) >= 500 ? this.vermelho : this.amarelo;
        const d = r.detalhes as { usuario?: string; resposta?: unknown } | undefined;
        linha(`${this.rotuloModulo('http')} ${this.negrito(cor(`◀ ${r.titulo}`))}${tempo}${this.fraco(`  · ${d?.usuario ?? ''}`)}`);
        if (this.payloads && d?.resposta !== undefined) extra(`${this.fraco('resposta:')} ${this.json(d.resposta)}`);
        break;
      }
      case 'porta-chamada':
        linha(
          `${this.rotuloModulo(r.modulo)} ${this.amarelo('🔌 PORTA SÍNCRONA')} ${this.nomeModulo(r.modulo)} ${this.amarelo('──►')} ${this.nomeModulo(r.destino ?? '?')}  ${r.titulo}${this.selo(r.conceito)}`,
        );
        break;
      case 'porta-retorno': {
        const cor = r.nivel === 'erro' ? this.vermelho : this.verde;
        linha(`${this.rotuloModulo(r.modulo)} ${cor('◄── retorno da porta:')} ${r.titulo}${tempo}`);
        break;
      }
      case 'evento-publicado': {
        linha(
          `${this.rotuloModulo(r.modulo)} ${this.negrito(this.amarelo(`📣 publicou ${r.evento?.nome ?? ''}`))}${this.fraco(` v${r.evento?.versao ?? 1}`)}${idEvento}${this.selo(r.conceito)}`,
        );
        const consumidores = r.consumidores ?? [];
        extra(
          consumidores.length > 0
            ? `${this.fraco('↳ o broker vai entregar para:')} ${consumidores.map((c) => this.nomeModulo(c)).join(', ')} ${this.fraco('(o publicador não sabe disso)')}`
            : this.fraco('↳ nenhum consumidor inscrito'),
        );
        if (r.evento?.causadoPor) extra(this.fraco(`↳ causado pelo evento #${r.evento.causadoPor.slice(0, 8)}`));
        if (this.payloads) extra(`${this.fraco('payload:')} ${this.json((r.detalhes as { payload?: unknown })?.payload)}`);
        break;
      }
      case 'evento-recebido':
        linha(`${this.rotuloModulo(r.modulo)} ${this.ciano(`📥 recebeu ${r.evento?.nome ?? ''}`)}${idEvento}${this.fraco(' (assíncrono, via broker)')}`);
        break;
      case 'evento-concluido':
        linha(`${this.rotuloModulo(r.modulo)} ${this.verde(`✔ concluiu ${r.evento?.nome ?? ''}`)}${tempo}`);
        break;
      case 'evento-falhou':
        linha(`${this.rotuloModulo(r.modulo)} ${this.negrito(this.vermelho(`✖ ${r.titulo}`))}${tempo}${this.selo(r.conceito)}`);
        break;
      case 'contrato-rejeitado':
        linha(`${this.rotuloModulo(r.modulo)} ${this.negrito(this.vermelho(`⛔ ${r.titulo}`))}${this.selo(r.conceito)}`);
        break;
      case 'atividade': {
        const cor = r.nivel === 'erro' ? this.vermelho : r.nivel === 'aviso' ? this.amarelo : r.nivel === 'sucesso' ? this.verde : (t: string) => t;
        linha(`${this.rotuloModulo(r.modulo)} ${cor(`• ${r.titulo}`)}${this.selo(r.conceito)}`);
        if (this.payloads && r.detalhes !== undefined) extra(`${this.fraco('dados:')} ${this.json(r.detalhes)}`);
        break;
      }
      case 'fluxo-concluido': {
        const d = r.detalhes as { cadeia?: string; entregasAConsumidores?: number; falhas?: number } | undefined;
        const cor = r.nivel === 'sucesso' ? this.verde : this.amarelo;
        linha(
          `${this.negrito(cor(`🏁 ${r.titulo}`))}${tempo}${this.fraco(` · ${d?.entregasAConsumidores ?? 0} entregas a consumidores · ${d?.falhas ?? 0} falhas`)}`,
        );
        extra(`${this.fraco('cadeia de eventos:')} ${this.negrito(d?.cadeia ?? '')}`);
        this.jaExplicado.delete(r.correlacaoId ?? '');
        return;
      }
      case 'sistema':
        linha(`${this.rotuloModulo('sistema')} ${r.titulo}`);
        break;
    }

    this.explicar(r, extra);
  }

  private explicar(r: Registro, extra: (texto: string) => void): void {
    if (this.explicacoes === 'nenhum') return;
    // Na publicação, a explicação geral do broker vem antes da explicação do evento.
    const textos = r.tipo === 'evento-publicado' ? [EXPLICACOES_ETAPAS.publicacao, r.explicacao] : [r.explicacao];
    const chave = r.correlacaoId ?? 'global';
    const vistas = this.jaExplicado.get(chave) ?? new Set<string>();
    this.jaExplicado.set(chave, vistas);
    for (const texto of textos) {
      if (!texto || vistas.has(texto)) continue;
      vistas.add(texto);
      extra(this.cor256(180)(`💡 ${texto}`));
    }
  }

  /** JSON em uma linha, com UUIDs encurtados (8 caracteres) e largura limitada. */
  private json(valor: unknown): string {
    if (valor === undefined) return this.fraco('—');
    let texto = JSON.stringify(valor) ?? String(valor);
    texto = texto.replace(/([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '$1…');
    if (texto.length > this.larguraJson) texto = `${texto.slice(0, this.larguraJson - 1)}…`;
    return this.fraco(texto);
  }
}

export function formatarMs(ms: number): string {
  return ms < 10 ? `${ms.toFixed(2).replace('.', ',')} ms` : `${Math.round(ms)} ms`;
}
