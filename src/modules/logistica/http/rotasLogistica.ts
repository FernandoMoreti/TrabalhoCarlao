import { Router } from 'express';
import { usuarioDe, type SegurancaHttp } from '../../../shared/http/seguranca';
import { rota } from '../../../shared/http/utilitarios';
import type { LogisticaService } from '../application/LogisticaService';

export function criarRotasLogistica(servico: LogisticaService, seguranca: SegurancaHttp): Router {
  const rotas = Router();

  rotas.get(
    '/entregas/pedido/:pedidoId',
    seguranca.autenticar,
    rota(async (req, res) => {
      res.json(await servico.consultarPorPedido(req.params.pedidoId!, usuarioDe(req)));
    }),
  );

  return rotas;
}
