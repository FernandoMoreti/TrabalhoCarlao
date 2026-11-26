import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodTypeAny, z } from 'zod';
import { ErroValidacao } from '../erros';

/** Encaminha erros de handlers assíncronos para o middleware de erro (Express 4). */
export function rota(manipulador: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    manipulador(req, res).catch(next);
  };
}

/** Valida dados de entrada contra um schema Zod, convertendo falhas em ErroValidacao (400). */
export function validar<S extends ZodTypeAny>(schema: S, dados: unknown, contexto?: string): z.infer<S> {
  const resultado = schema.safeParse(dados);
  if (!resultado.success) throw ErroValidacao.deZod(resultado.error, contexto);
  return resultado.data;
}
