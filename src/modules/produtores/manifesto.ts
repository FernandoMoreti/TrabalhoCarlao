import { Eventos } from '../../shared/events/eventos';

export const manifesto = {
  nome: 'produtores',
  responsabilidade: 'Cadastro do produtor rural: documento, propriedade, município e UF.',
  dependeDe: [] as string[],
  publica: [Eventos.ProdutorCadastrado] as string[],
  escuta: [] as string[],
};
