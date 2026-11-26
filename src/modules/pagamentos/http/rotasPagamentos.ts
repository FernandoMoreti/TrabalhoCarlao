import { Router } from 'express';
import type { SegurancaHttp } from '../../../shared/http/seguranca';
import { rota } from '../../../shared/http/utilitarios';
import { Perfil } from '../../../shared/perfil';
import type { PagamentoService } from '../application/PagamentoService';

export function criarRotasPagamentos(servico: PagamentoService, seguranca: SegurancaHttp): Router {
  const rotas = Router();

  /** Pagamento e repasses de um pedido (auditoria financeira). */
  rotas.get(
    '/pagamentos/pedido/:pedidoId',
    ...seguranca.exigirPerfil(Perfil.ADMIN),
    rota(async (req, res) => {
      res.json(await servico.consultarPorPedido(req.params.pedidoId!));
    }),
  );

  return rotas;
}
