import { Router } from 'express';
import type { SegurancaHttp } from '../../../shared/http/seguranca';
import { rota } from '../../../shared/http/utilitarios';
import { Perfil } from '../../../shared/perfil';
import type { RelatoriosService } from '../application/RelatoriosService';

export function criarRotasRelatorios(servico: RelatoriosService, seguranca: SegurancaHttp): Router {
  const rotas = Router();
  const somenteAdmin = seguranca.exigirPerfil(Perfil.ADMIN);

  rotas.get(
    '/relatorios/vendas-por-produtor',
    ...somenteAdmin,
    rota(async (_req, res) => {
      res.json(await servico.vendasPorProdutor());
    }),
  );

  rotas.get(
    '/relatorios/produtos-mais-vendidos',
    ...somenteAdmin,
    rota(async (req, res) => {
      const limite = Number(req.query.limite ?? 10);
      res.json(await servico.produtosMaisVendidos(Number.isFinite(limite) && limite > 0 ? limite : 10));
    }),
  );

  return rotas;
}
