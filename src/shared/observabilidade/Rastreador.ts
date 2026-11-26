import { performance } from 'node:perf_hooks';
import { contextoAtual, executarNoContexto, novoIdCorrelacao } from './contexto';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 * RASTREADOR — registro estruturado de TODAS as etapas de um fluxo
 * ═════════════════════════════════════════════════════════════════════════════
 * Preocupação TRANSVERSAL (observabilidade). Ele só recebe registros e os
 * repassa a "ouvintes" (impressora de terminal, painel web via SSE, testes).
 *
 * Quem alimenta o rastreador SEM que os módulos percebam:
 *   - EventBusRastreado (decorator do EventBus)   → publicação/entrega de eventos
 *   - rastrearPorta (proxy das portas síncronas)  → chamadas entre módulos
 *   - rastreamentoHttp (middleware Express)       → entrada/saída HTTP
 * Os módulos só usam o `Diario` (interface mínima, injetada pelo Composition
 * Root) para narrar suas decisões de negócio. Sem rastreador, o diário é mudo.
 */

export type TipoRegistro =
  | 'sistema'
  | 'http-entrada'
  | 'http-saida'
  | 'porta-chamada'
  | 'porta-retorno'
  | 'evento-publicado'
  | 'evento-recebido'
  | 'evento-concluido'
  | 'evento-falhou'
  | 'contrato-rejeitado'
  | 'atividade'
  | 'fluxo-iniciado'
  | 'fluxo-concluido';

export type NivelRegistro = 'info' | 'sucesso' | 'aviso' | 'erro';

export interface Registro {
  seq: number;
  /** Instante real (relógio de parede), para medir o fluxo durante a apresentação. */
  instante: string;
  tipo: TipoRegistro;
  /** Quem está executando: um módulo, 'http' ou 'sistema'. */
  modulo: string;
  /** Em chamadas de porta: o módulo chamado. */
  destino?: string;
  titulo: string;
  /** Texto didático: qual conceito esta etapa demonstra. */
  explicacao?: string;
  /** Rótulo curto do conceito (ex.: "Idempotência", "Strategy"). */
  conceito?: string;
  detalhes?: unknown;
  correlacaoId?: string;
  profundidade: number;
  evento?: { id: string; nome: string; versao?: number; causadoPor?: string };
  /** Em publicações: módulos que vão receber o evento. */
  consumidores?: string[];
  duracaoMs?: number;
  status?: number;
  nivel: NivelRegistro;
}

export type NovoRegistro = Omit<Registro, 'seq' | 'instante' | 'profundidade' | 'nivel'> &
  Partial<Pick<Registro, 'profundidade' | 'nivel'>>;

/** Interface mínima que os MÓDULOS recebem para narrar suas decisões de negócio. */
export interface Diario {
  registrar(
    mensagem: string,
    opcoes?: { conceito?: string; explicacao?: string; detalhes?: unknown; nivel?: NivelRegistro },
  ): void;
}

/** Diário padrão dos módulos quando ninguém injeta um (testes unitários, uso isolado). */
export const DIARIO_SILENCIOSO: Diario = { registrar: () => {} };

export interface DescricaoPorta {
  origem: string;
  destino: string;
  porta: string;
  metodos: string[];
}

export type OuvinteRegistro = (registro: Registro) => void;

/** Acompanhamento de um fluxo em andamento: quantas etapas assíncronas ainda faltam. */
interface FluxoEmAndamento {
  pendentes: number;
  inicio: number;
  rotulo?: string;
  eventos: string[];
  entregas: number;
  falhas: number;
}

export class Rastreador {
  private sequencia = 0;
  private readonly registros: Registro[] = [];
  private readonly ouvintes = new Set<OuvinteRegistro>();
  private readonly assinaturas = new Map<string, Set<string>>();
  private readonly portas: DescricaoPorta[] = [];
  /** Profundidade causal de cada evento publicado (para indentar a cascata). */
  private readonly profundidades = new Map<string, number>();
  private readonly fluxos = new Map<string, FluxoEmAndamento>();

  constructor(private readonly capacidade = 3000) {}

  registrar(dados: NovoRegistro): Registro {
    const contexto = contextoAtual();
    const registro: Registro = {
      ...dados,
      seq: ++this.sequencia,
      instante: new Date().toISOString(),
      correlacaoId: dados.correlacaoId ?? contexto?.correlacaoId,
      profundidade: dados.profundidade ?? contexto?.profundidade ?? 0,
      nivel: dados.nivel ?? 'info',
    };
    this.registros.push(registro);
    if (this.registros.length > this.capacidade) this.registros.shift();
    for (const ouvinte of this.ouvintes) {
      try {
        ouvinte(registro);
      } catch {
        // Um ouvinte com defeito (ex.: navegador desconectado) nunca afeta o negócio.
      }
    }
    this.acompanharFluxo(registro);
    return registro;
  }

  /**
   * Conta as etapas pendentes de cada fluxo: a requisição HTTP e cada entrega de
   * evento a um consumidor. Quando chega a zero, a cascata assíncrona terminou
   * e é emitido um registro 'fluxo-concluido' com o resumo.
   */
  private acompanharFluxo(registro: Registro): void {
    const id = registro.correlacaoId;
    if (!id || registro.tipo === 'fluxo-concluido') return;
    let fluxo = this.fluxos.get(id);
    if (!fluxo) {
      if (registro.tipo !== 'http-entrada' && registro.tipo !== 'fluxo-iniciado' && registro.tipo !== 'evento-publicado') return;
      fluxo = { pendentes: 0, inicio: performance.now(), eventos: [], entregas: 0, falhas: 0 };
      this.fluxos.set(id, fluxo);
    }
    switch (registro.tipo) {
      case 'http-entrada':
      case 'fluxo-iniciado':
        fluxo.pendentes++;
        fluxo.rotulo = registro.titulo;
        break;
      case 'http-saida':
        fluxo.pendentes--;
        break;
      case 'evento-publicado':
        fluxo.eventos.push(registro.evento?.nome ?? '?');
        fluxo.pendentes += registro.consumidores?.length ?? 0;
        break;
      case 'evento-concluido':
        fluxo.pendentes--;
        fluxo.entregas++;
        break;
      case 'evento-falhou':
        fluxo.pendentes--;
        fluxo.entregas++;
        fluxo.falhas++;
        break;
      default:
        return;
    }
    this.verificarConclusao(id, fluxo);
  }

  private verificarConclusao(id: string, fluxo: FluxoEmAndamento): void {
    if (fluxo.pendentes <= 0) {
      this.fluxos.delete(id);
      const cadeia = fluxo.eventos.length > 0 ? fluxo.eventos.join(' → ') : 'nenhum evento';
      this.registrar({
        tipo: 'fluxo-concluido',
        modulo: 'sistema',
        titulo: `fluxo ${id} concluído${fluxo.rotulo ? ` (${fluxo.rotulo})` : ''}`,
        detalhes: {
          eventos: fluxo.eventos,
          entregasAConsumidores: fluxo.entregas,
          falhas: fluxo.falhas,
          cadeia,
        },
        duracaoMs: performance.now() - fluxo.inicio,
        correlacaoId: id,
        profundidade: 0,
        nivel: fluxo.falhas > 0 ? 'aviso' : 'sucesso',
      });
    }
  }

  /**
   * Abre um fluxo rastreado para código que NÃO entra por HTTP (carga inicial,
   * demonstração, scripts). Tudo o que `funcao` fizer — inclusive os eventos em
   * cascata — fica sob o mesmo ID de correlação.
   */
  async executarFluxo<T>(rotulo: string, funcao: () => Promise<T>, correlacaoId = novoIdCorrelacao()): Promise<T> {
    return executarNoContexto({ correlacaoId, profundidade: 0 }, async () => {
      this.registrar({ tipo: 'fluxo-iniciado', modulo: 'sistema', titulo: rotulo, correlacaoId, profundidade: 0 });
      try {
        return await funcao();
      } finally {
        const fluxo = this.fluxos.get(correlacaoId);
        if (fluxo) {
          fluxo.pendentes--;
          this.verificarConclusao(correlacaoId, fluxo);
        }
      }
    });
  }

  /** Inscreve um ouvinte; devolve a função para cancelar a inscrição. */
  ouvir(ouvinte: OuvinteRegistro): () => void {
    this.ouvintes.add(ouvinte);
    return () => this.ouvintes.delete(ouvinte);
  }

  historico(): readonly Registro[] {
    return this.registros;
  }

  /** Registros de um único fluxo, na ordem em que aconteceram. */
  fluxo(correlacaoId: string): Registro[] {
    return this.registros.filter((r) => r.correlacaoId === correlacaoId);
  }

  limpar(): void {
    this.registros.length = 0;
  }

  /** Diário de um módulo: cada mensagem herda a correlação do fluxo em andamento. */
  diario(modulo: string): Diario {
    return {
      registrar: (mensagem, opcoes = {}) => {
        this.registrar({ tipo: 'atividade', modulo, titulo: mensagem, ...opcoes });
      },
    };
  }

  // ── Topologia (quem escuta o quê, quais portas existem) ─────────────────────

  registrarAssinatura(evento: string, consumidor: string): void {
    const consumidores = this.assinaturas.get(evento) ?? new Set<string>();
    consumidores.add(consumidor);
    this.assinaturas.set(evento, consumidores);
  }

  consumidoresDe(evento: string): string[] {
    return [...(this.assinaturas.get(evento) ?? [])];
  }

  registrarPorta(descricao: DescricaoPorta): void {
    this.portas.push(descricao);
  }

  topologia(): { eventos: Array<{ evento: string; consumidores: string[] }>; portas: DescricaoPorta[] } {
    return {
      eventos: [...this.assinaturas].map(([evento, consumidores]) => ({ evento, consumidores: [...consumidores] })),
      portas: [...this.portas],
    };
  }

  memorizarProfundidade(eventoId: string, profundidade: number): void {
    this.profundidades.set(eventoId, profundidade);
    if (this.profundidades.size > this.capacidade) {
      const maisAntigo = this.profundidades.keys().next().value;
      if (maisAntigo !== undefined) this.profundidades.delete(maisAntigo);
    }
  }

  profundidadeDe(eventoId: string): number {
    return this.profundidades.get(eventoId) ?? 0;
  }
}
