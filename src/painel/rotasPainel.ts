/**
 * PAINEL DE OBSERVABILIDADE (somente desenvolvimento/apresentação).
 *
 * Não é um módulo de negócio: é uma ferramenta de infraestrutura montada pelo
 * Composition Root. Lê o Rastreador e transmite cada registro ao navegador em
 * tempo real por Server-Sent Events (SSE). A página (public/painel.html)
 * desenha a topologia e anima cada etapa: HTTP → porta → evento → consumidor.
 */
import path from 'node:path';
import { Router, type Response } from 'express';
import { EXPLICACOES_ETAPAS, EXPLICACOES_EVENTOS } from '../shared/observabilidade/explicacoes';
import type { Rastreador } from '../shared/observabilidade/Rastreador';

export interface ContaDemo {
  perfil: string;
  nome: string;
  email: string;
  senha: string;
}

export interface OpcoesPainel {
  rastreador: Rastreador;
  /** Estado atual do sistema exibido ao lado da linha do tempo (ex.: estoque). */
  estado: () => Promise<unknown>;
  /** Contas de demonstração usadas pelos botões de cenário. */
  contasDemo?: ContaDemo[];
  /** Módulos e o que cada um publica/escuta (dos manifestos). */
  modulos: Array<{ nome: string; responsabilidade: string; publica: string[]; escuta: string[]; dependeDe: string[] }>;
}

// src/painel → raiz do projeto; dist/painel → raiz do projeto (mesma profundidade).
const ARQUIVO_PAINEL = path.join(__dirname, '..', '..', 'public', 'painel.html');

export function criarRotasPainel(opcoes: OpcoesPainel): Router {
  const rotas = Router();
  const { rastreador } = opcoes;

  rotas.get('/painel', (_req, res) => {
    res.sendFile(ARQUIVO_PAINEL);
  });

  rotas.get('/painel/api/config', (_req, res) => {
    res.json({
      modulos: opcoes.modulos,
      topologia: rastreador.topologia(),
      contasDemo: opcoes.contasDemo ?? [],
      explicacoes: { etapas: EXPLICACOES_ETAPAS, eventos: EXPLICACOES_EVENTOS },
    });
  });

  rotas.get('/painel/api/estado', async (_req, res, next) => {
    try {
      res.json(await opcoes.estado());
    } catch (erro) {
      next(erro);
    }
  });

  rotas.get('/painel/api/historico', (_req, res) => {
    res.json(rastreador.historico());
  });

  rotas.post('/painel/api/limpar', (_req, res) => {
    rastreador.limpar();
    res.status(204).end();
  });

  // Fluxo contínuo de registros (Server-Sent Events).
  rotas.get('/painel/api/stream', (req, res: Response) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write('retry: 2000\n\n');
    const enviar = (dados: unknown) => res.write(`data: ${JSON.stringify(dados)}\n\n`);
    const cancelar = rastreador.ouvir(enviar);
    const batimento = setInterval(() => res.write(': ping\n\n'), 15_000);
    req.on('close', () => {
      clearInterval(batimento);
      cancelar();
    });
  });

  return rotas;
}
