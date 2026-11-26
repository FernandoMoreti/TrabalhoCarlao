import { Router } from 'express';
import { usuarioDe, type SegurancaHttp } from '../../../shared/http/seguranca';
import { rota } from '../../../shared/http/utilitarios';
import { Perfil } from '../../../shared/perfil';
import type { CatalogoService } from '../application/CatalogoService';

export function criarRotasCatalogo(servico: CatalogoService, seguranca: SegurancaHttp): Router {
  const rotas = Router();

  // Vitrine pública: caminho de LEITURA de maior volume (candidato a cache/réplicas).
  rotas.get(
    '/produtos',
    rota(async (req, res) => {
      const categoria = typeof req.query.categoria === 'string' ? req.query.categoria : undefined;
      const produtorId = typeof req.query.produtorId === 'string' ? req.query.produtorId : undefined;
      res.json(await servico.listarProdutos({ categoria, produtorId }));
    }),
  );

  rotas.get(
    '/produtos/:id',
    rota(async (req, res) => {
      res.json(await servico.obterProduto(req.params.id!));
    }),
  );

  rotas.post(
    '/produtos',
    ...seguranca.exigirPerfil(Perfil.PRODUTOR),
    rota(async (req, res) => {
      res.status(201).json(await servico.cadastrarProduto(usuarioDe(req).usuarioId, req.body));
    }),
  );

  return rotas;
}
