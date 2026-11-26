import { ErroValidacao } from '../../../shared/erros';

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;
export type UF = (typeof UFS)[number];

export enum TipoDocumento {
  CPF = 'CPF',
  CNPJ = 'CNPJ',
}

export interface DadosProdutor {
  id: string;
  usuarioId: string;
  nome: string;
  documento: string;
  propriedade: string;
  municipio: string;
  uf: UF;
  cadastradoEm: Date;
}

/**
 * Produtor rural: identidade de negócio (documento, propriedade, localização).
 * Coesão funcional: todas as regras são sobre o cadastro do produtor.
 * NÃO conhece produtos nem login (separado de Autenticação: mudam por motivos diferentes).
 */
export class Produtor {
  readonly id: string;
  readonly usuarioId: string;
  readonly nome: string;
  readonly documento: string;
  readonly tipoDocumento: TipoDocumento;
  readonly propriedade: string;
  readonly municipio: string;
  readonly uf: UF;
  readonly cadastradoEm: Date;

  constructor(dados: DadosProdutor) {
    const digitos = dados.documento.replace(/\D/g, '');
    if (digitos.length !== 11 && digitos.length !== 14) {
      throw new ErroValidacao('Documento deve ser um CPF (11 dígitos) ou CNPJ (14 dígitos)');
    }
    this.id = dados.id;
    this.usuarioId = dados.usuarioId;
    this.nome = dados.nome;
    this.documento = digitos;
    this.tipoDocumento = digitos.length === 11 ? TipoDocumento.CPF : TipoDocumento.CNPJ;
    this.propriedade = dados.propriedade;
    this.municipio = dados.municipio;
    this.uf = dados.uf;
    this.cadastradoEm = dados.cadastradoEm;
  }

  /** Documento mascarado: dado pessoal (LGPD) não é exposto em consultas públicas. */
  documentoMascarado(): string {
    return `${'*'.repeat(this.documento.length - 4)}${this.documento.slice(-4)}`;
  }

  paraVisaoPublica() {
    return {
      id: this.id,
      nome: this.nome,
      tipoDocumento: this.tipoDocumento,
      documento: this.documentoMascarado(),
      propriedade: this.propriedade,
      municipio: this.municipio,
      uf: this.uf,
    };
  }
}
