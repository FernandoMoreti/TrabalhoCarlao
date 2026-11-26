/**
 * FUNÇÃO DE APTIDÃO ARQUITETURAL (fitness function — Ford, Parsons & Kua).
 *
 * Verifica automaticamente as regras do monólito modular, impedindo a erosão
 * da arquitetura ao longo do tempo:
 *   R1 — nenhum módulo importa arquivos de outro módulo
 *   R2 — src/shared nunca importa módulos
 *   R3 — todo módulo tem index.ts, manifesto.ts e as camadas domain/application/infra/http
 *   R4 — manifestos só declaram eventos existentes; todo evento escutado é publicado
 *        por alguém; e o que o CÓDIGO publica/assina bate com o manifesto
 *   R5 — o grafo "dependeDe" (dependências síncronas) é acíclico e só cita módulos existentes
 *
 * Também calcula as métricas de acoplamento de Richards & Ford:
 *   Ca (aferente), Ce (eferente) e Instabilidade I = Ce / (Ca + Ce).
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

export type Regra = 'R1' | 'R2' | 'R3' | 'R4' | 'R5';

export interface Violacao {
  regra: Regra;
  descricao: string;
}

export interface MetricaModulo {
  modulo: string;
  ca: number;
  ce: number;
  instabilidade: number;
  publica: string[];
  escuta: string[];
}

export interface ResultadoVerificacao {
  modulos: string[];
  violacoes: Violacao[];
  metricas: MetricaModulo[];
}

const SchemaManifesto = z.object({
  nome: z.string().min(1),
  responsabilidade: z.string().min(10),
  dependeDe: z.array(z.string()),
  publica: z.array(z.string()),
  escuta: z.array(z.string()),
});
type Manifesto = z.infer<typeof SchemaManifesto>;

const CAMADAS = ['domain', 'application', 'infra', 'http'] as const;

// ── utilitários de arquivos ─────────────────────────────────────────────────

function listarArquivosTs(diretorio: string): string[] {
  if (!fs.existsSync(diretorio)) return [];
  const resultado: string[] = [];
  for (const entrada of fs.readdirSync(diretorio, { withFileTypes: true })) {
    const caminho = path.join(diretorio, entrada.name);
    if (entrada.isDirectory()) resultado.push(...listarArquivosTs(caminho));
    else if (entrada.isFile() && entrada.name.endsWith('.ts') && !entrada.name.endsWith('.d.ts')) resultado.push(caminho);
  }
  return resultado;
}

function removerComentarios(codigo: string): string {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Extrai especificadores de import/export/require/import() de um arquivo TS. */
export function extrairImports(codigo: string): string[] {
  const limpo = removerComentarios(codigo);
  const padrao =
    /(?:import|export)\s+(?:type\s+)?(?:[^;]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
  const especificadores: string[] = [];
  for (const m of limpo.matchAll(padrao)) {
    const especificador = m[1] ?? m[2] ?? m[3];
    if (especificador) especificadores.push(especificador);
  }
  return especificadores;
}

function relativo(raiz: string, arquivo: string): string {
  return path.relative(raiz, arquivo).split(path.sep).join('/');
}

/** Nome do módulo ao qual um caminho absoluto pertence (ou null). */
function moduloDe(raizModulos: string, caminhoAbsoluto: string): string | null {
  const rel = path.relative(raizModulos, caminhoAbsoluto);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const [primeiro] = rel.split(path.sep);
  return primeiro && primeiro !== '' ? primeiro : null;
}

function estaDentro(diretorio: string, caminho: string): boolean {
  const rel = path.relative(diretorio, caminho);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

async function importarTs(arquivo: string): Promise<Record<string, unknown>> {
  const modulo = (await import(pathToFileURL(arquivo).href)) as Record<string, unknown>;
  // Quando carregado como CommonJS via ESM, os exports podem vir em `default`.
  const padrao = modulo.default as Record<string, unknown> | undefined;
  return { ...(padrao && typeof padrao === 'object' ? padrao : {}), ...modulo };
}

// ── verificação ─────────────────────────────────────────────────────────────

export async function verificarArquitetura(raizSrc = path.resolve(process.cwd(), 'src')): Promise<ResultadoVerificacao> {
  const violacoes: Violacao[] = [];
  const raizModulos = path.join(raizSrc, 'modules');
  const raizShared = path.join(raizSrc, 'shared');

  const modulos = fs.existsSync(raizModulos)
    ? fs
        .readdirSync(raizModulos, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
    : [];

  // R1 — imports entre módulos
  for (const arquivo of listarArquivosTs(raizModulos)) {
    const origem = moduloDe(raizModulos, arquivo)!;
    for (const especificador of extrairImports(fs.readFileSync(arquivo, 'utf-8'))) {
      if (!especificador.startsWith('.')) continue;
      const destino = moduloDe(raizModulos, path.resolve(path.dirname(arquivo), especificador));
      if (destino && destino !== origem) {
        violacoes.push({
          regra: 'R1',
          descricao: `${relativo(raizSrc, arquivo)} importa "${especificador}" (módulo "${destino}"). Use eventos ou uma porta injetada.`,
        });
      }
    }
  }

  // R2 — shared não importa módulos
  for (const arquivo of listarArquivosTs(raizShared)) {
    for (const especificador of extrairImports(fs.readFileSync(arquivo, 'utf-8'))) {
      if (!especificador.startsWith('.')) continue;
      if (estaDentro(raizModulos, path.resolve(path.dirname(arquivo), especificador))) {
        violacoes.push({ regra: 'R2', descricao: `${relativo(raizSrc, arquivo)} (shared) importa o módulo "${especificador}"` });
      }
    }
  }

  // R3 — estrutura obrigatória + leitura dos manifestos
  const manifestos = new Map<string, Manifesto>();
  for (const modulo of modulos) {
    const dir = path.join(raizModulos, modulo);
    if (!fs.existsSync(path.join(dir, 'index.ts'))) {
      violacoes.push({ regra: 'R3', descricao: `módulo "${modulo}" não tem index.ts (API pública)` });
    }
    for (const camada of CAMADAS) {
      if (!fs.existsSync(path.join(dir, camada))) {
        violacoes.push({ regra: 'R3', descricao: `módulo "${modulo}" não tem a camada ${camada}/` });
      }
    }
    const arquivoManifesto = path.join(dir, 'manifesto.ts');
    if (!fs.existsSync(arquivoManifesto)) {
      violacoes.push({ regra: 'R3', descricao: `módulo "${modulo}" não tem manifesto.ts` });
      continue;
    }
    const exportado = (await importarTs(arquivoManifesto)).manifesto;
    const lido = SchemaManifesto.safeParse(exportado);
    if (!lido.success) {
      violacoes.push({ regra: 'R3', descricao: `manifesto de "${modulo}" é inválido: ${lido.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}` });
      continue;
    }
    if (lido.data.nome !== modulo) {
      violacoes.push({ regra: 'R3', descricao: `manifesto da pasta "${modulo}" declara nome "${lido.data.nome}"` });
    }
    manifestos.set(modulo, lido.data);
  }

  // R4 — eventos
  const arquivoEventos = path.join(raizShared, 'events', 'eventos.ts');
  const catalogo = fs.existsSync(arquivoEventos)
    ? new Set(Object.values(((await importarTs(arquivoEventos)).Eventos ?? {}) as Record<string, string>))
    : new Set<string>();
  const publicadosPorAlguem = new Set([...manifestos.values()].flatMap((m) => m.publica));

  for (const [modulo, m] of manifestos) {
    for (const evento of m.publica) {
      if (!catalogo.has(evento)) violacoes.push({ regra: 'R4', descricao: `"${modulo}" declara publicar evento inexistente "${evento}"` });
    }
    for (const evento of m.escuta) {
      if (!catalogo.has(evento)) violacoes.push({ regra: 'R4', descricao: `"${modulo}" declara escutar evento inexistente "${evento}"` });
      else if (!publicadosPorAlguem.has(evento)) violacoes.push({ regra: 'R4', descricao: `"${modulo}" escuta "${evento}", mas nenhum módulo o publica` });
    }

    // Coerência código ↔ manifesto (o manifesto não pode "mentir").
    const codigo = listarArquivosTs(path.join(raizModulos, modulo))
      .map((a) => removerComentarios(fs.readFileSync(a, 'utf-8')))
      .join('\n');
    const noCodigo = (verbo: string) => new Set([...codigo.matchAll(new RegExp(`\\.${verbo}\\(\\s*Eventos\\.(\\w+)`, 'g'))].map((x) => x[1]!));
    const publicaNoCodigo = noCodigo('publicar');
    const assinaNoCodigo = noCodigo('assinar');
    for (const e of publicaNoCodigo) if (!m.publica.includes(e)) violacoes.push({ regra: 'R4', descricao: `"${modulo}" publica "${e}" no código, mas não declara no manifesto` });
    for (const e of m.publica) if (!publicaNoCodigo.has(e)) violacoes.push({ regra: 'R4', descricao: `"${modulo}" declara publicar "${e}", mas o código não publica` });
    for (const e of assinaNoCodigo) if (!m.escuta.includes(e)) violacoes.push({ regra: 'R4', descricao: `"${modulo}" assina "${e}" no código, mas não declara no manifesto` });
    for (const e of m.escuta) if (!assinaNoCodigo.has(e)) violacoes.push({ regra: 'R4', descricao: `"${modulo}" declara escutar "${e}", mas o código não assina` });
  }

  // R5 — dependências síncronas: módulos existentes e grafo acíclico
  for (const [modulo, m] of manifestos) {
    for (const dep of m.dependeDe) {
      if (!manifestos.has(dep)) violacoes.push({ regra: 'R5', descricao: `"${modulo}" depende de módulo inexistente "${dep}"` });
    }
  }
  for (const ciclo of encontrarCiclos(manifestos)) {
    violacoes.push({ regra: 'R5', descricao: `ciclo de dependências: ${ciclo.join(' → ')}` });
  }

  // Métricas Ca / Ce / I
  const metricas: MetricaModulo[] = [...manifestos.values()].map((m) => {
    const ce = m.dependeDe.filter((d) => manifestos.has(d)).length;
    const ca = [...manifestos.values()].filter((outro) => outro.dependeDe.includes(m.nome)).length;
    return {
      modulo: m.nome,
      ca,
      ce,
      instabilidade: ca + ce === 0 ? 0 : ce / (ca + ce),
      publica: m.publica,
      escuta: m.escuta,
    };
  });

  return { modulos, violacoes, metricas };
}

function encontrarCiclos(manifestos: Map<string, Manifesto>): string[][] {
  const ciclos: string[][] = [];
  const estado = new Map<string, 'visitando' | 'visitado'>();
  const pilha: string[] = [];

  const visitar = (no: string) => {
    estado.set(no, 'visitando');
    pilha.push(no);
    for (const vizinho of manifestos.get(no)?.dependeDe ?? []) {
      if (!manifestos.has(vizinho)) continue;
      if (estado.get(vizinho) === 'visitando') {
        ciclos.push([...pilha.slice(pilha.indexOf(vizinho)), vizinho]);
      } else if (!estado.has(vizinho)) {
        visitar(vizinho);
      }
    }
    pilha.pop();
    estado.set(no, 'visitado');
  };

  for (const no of manifestos.keys()) if (!estado.has(no)) visitar(no);
  return ciclos;
}

// ── relatório em texto ──────────────────────────────────────────────────────

export function formatarRelatorio(resultado: ResultadoVerificacao): string {
  const linhas: string[] = [];
  const cab = ['Módulo', 'Ca', 'Ce', 'I', 'Publica', 'Escuta'];
  const dados = resultado.metricas.map((m) => [
    m.modulo,
    String(m.ca),
    String(m.ce),
    m.instabilidade.toFixed(2),
    m.publica.join(', ') || '—',
    m.escuta.length > 3 ? `${m.escuta.length} eventos (ver manifesto)` : m.escuta.join(', ') || '—',
  ]);
  const larguras = cab.map((c, i) => Math.max(c.length, ...dados.map((d) => d[i]!.length)));
  const linha = (cols: string[]) => `│ ${cols.map((c, i) => (i >= 1 && i <= 3 ? c.padStart(larguras[i]!) : c.padEnd(larguras[i]!))).join(' │ ')} │`;
  const borda = (e: string, m: string, d: string) => `${e}${larguras.map((l) => '─'.repeat(l + 2)).join(m)}${d}`;

  linhas.push(borda('┌', '┬', '┐'), linha(cab), borda('├', '┼', '┤'));
  for (const d of dados) linhas.push(linha(d));
  linhas.push(borda('└', '┴', '┘'));
  linhas.push('  Ca = acoplamento aferente (quantos módulos dependem dele, por porta síncrona)');
  linhas.push('  Ce = acoplamento eferente (de quantos módulos ele depende, por porta síncrona)');
  linhas.push('  I  = Ce / (Ca + Ce)  → 0 = estável · 1 = instável. Eventos não geram acoplamento estático.');
  return linhas.join('\n');
}
