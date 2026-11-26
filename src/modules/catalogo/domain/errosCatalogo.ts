import { ErroRegraNegocio } from '../../../shared/erros';

export class ErroEstoqueInsuficiente extends ErroRegraNegocio {
  readonly codigo: string = 'ESTOQUE_INSUFICIENTE';

  constructor(nomeProduto: string, solicitado: number, disponivel: number, produtoId: string) {
    super(`Estoque insuficiente para "${nomeProduto}": solicitado ${solicitado}, disponível ${disponivel}`, {
      produtoId,
      solicitado,
      disponivel,
    });
  }
}

export class ErroReservaExpirada extends ErroRegraNegocio {
  readonly codigo: string = 'RESERVA_EXPIRADA';
}
