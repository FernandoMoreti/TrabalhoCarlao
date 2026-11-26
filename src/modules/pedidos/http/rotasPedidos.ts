import { Router } from 'express';
import { usuarioDe, type SegurancaHttp } from '../../../shared/http/seguranca';
import { rota } from '../../../shared/http/utilitarios';
import { Perfil } from '../../../shared/perfil';
import type { PedidoService } from '../application/PedidoService';
import { CriarPedidoRequest } from '../domain/CriarPedidoRequest';

/** Camada HTTP: traduz HTTP ↔ DTO. Nenhuma regra de negócio aqui. */
export function criarRotasPedidos(servico: PedidoService, seguranca: SegurancaHttp): Router {
  const rotas = Router();

  rotas.post(
    '/pedidos',
    ...seguranca.exigirPerfil(Perfil.COMPRADOR),
    rota(async (req, res) => {
      const corpo = (req.body ?? {}) as Record<string, unknown>;
      // O comprador vem do TOKEN, nunca do corpo (evita criar pedido em nome de outro).
      const requisicao = new CriarPedidoRequest({
        compradorId: usuarioDe(req).usuarioId,
        metodoPagamento: corpo.metodoPagamento as never,
        itens: corpo.itens as never,
      });
      const pedido = await servico.criarPedido(requisicao);
      res.status(201).json(pedido.paraVisao());
    }),
  );

  rotas.get(
    '/pedidos/:id',
    seguranca.autenticar,
    rota(async (req, res) => {
      const pedido = await servico.consultar(req.params.id!, usuarioDe(req));
      res.json(pedido.paraVisao());
    }),
  );

  return rotas;
}
