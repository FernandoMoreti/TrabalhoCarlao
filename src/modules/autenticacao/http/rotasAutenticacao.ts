import { Router } from 'express';
import { z } from 'zod';
import { rota, validar } from '../../../shared/http/utilitarios';
import { Perfil } from '../../../shared/perfil';
import { LoginRequest, RegistrarUsuarioRequest, type AutenticacaoService } from '../application/AutenticacaoService';

/**
 * Pelo endpoint público só é possível registrar PRODUTOR ou COMPRADOR.
 * ADMIN é criado pelo Composition Root/servidor (segurança).
 */
const RegistroPublico = RegistrarUsuarioRequest.extend({
  perfil: z.enum([Perfil.PRODUTOR, Perfil.COMPRADOR]),
});

export function criarRotasAutenticacao(servico: AutenticacaoService): Router {
  const rotas = Router();

  rotas.post(
    '/auth/registrar',
    rota(async (req, res) => {
      const dados = validar(RegistroPublico, req.body, 'Dados de registro inválidos');
      res.status(201).json(await servico.registrar(dados));
    }),
  );

  rotas.post(
    '/auth/login',
    rota(async (req, res) => {
      const dados = validar(LoginRequest, req.body, 'Dados de login inválidos');
      res.json(await servico.login(dados));
    }),
  );

  return rotas;
}
