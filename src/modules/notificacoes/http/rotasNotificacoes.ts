import { Router } from 'express';
import { usuarioDe, type SegurancaHttp } from '../../../shared/http/seguranca';
import { rota } from '../../../shared/http/utilitarios';
import type { NotificacaoService } from '../application/NotificacaoService';

export function criarRotasNotificacoes(servico: NotificacaoService, seguranca: SegurancaHttp): Router {
  const rotas = Router();

  rotas.get(
    '/notificacoes/minhas',
    seguranca.autenticar,
    rota(async (req, res) => {
      res.json(await servico.listarDoUsuario(usuarioDe(req).usuarioId));
    }),
  );

  return rotas;
}
