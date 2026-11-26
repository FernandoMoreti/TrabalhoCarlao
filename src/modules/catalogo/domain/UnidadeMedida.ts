/**
 * Unidade de venda. Enum (e não string livre) elimina a conascência de
 * significado: "kg", "Kg", "quilo" deixam de ser variações possíveis.
 */
export enum UnidadeMedida {
  KG = 'KG',
  UNIDADE = 'UNIDADE',
  DUZIA = 'DUZIA',
  MACO = 'MACO',
  LITRO = 'LITRO',
  CAIXA = 'CAIXA',
}

/** Unidades que admitem quantidade fracionada (ex.: 1,5 kg). As demais exigem inteiros. */
export const UNIDADES_FRACIONAVEIS: ReadonlySet<UnidadeMedida> = new Set([UnidadeMedida.KG, UnidadeMedida.LITRO]);
