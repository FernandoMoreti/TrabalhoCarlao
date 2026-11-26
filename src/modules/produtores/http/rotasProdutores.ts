import { Router } from 'express';
import { usuarioDe, type SegurancaHttp } from '../../../shared/http/seguranca';
import { rota } from '../../../shared/http/utilitarios';
import { Perfil } from '../../../shared/perfil';
import type { ProdutorService } from '../application/ProdutorService';

export function criarRotasProdutores(servico: ProdutorService, seguranca: SegurancaHttp): Router {
  const rotas = Router();

  rotas.post(
    '/produtores',
    ...seguranca.exigirPerfil(Perfil.PRODUTOR),
    rota(async (req, res) => {
      const produtor = await servico.cadastrar(usuarioDe(req).usuarioId, req.body);
      res.status(201).json(produtor.paraVisaoPublica());
    }),
  );

  rotas.get(
    '/produtores/:id',
    rota(async (req, res) => {
      const produtor = await servico.buscarPorId(req.params.id!);
      res.json(produtor.paraVisaoPublica());
    }),
  );

  return rotas;
}
