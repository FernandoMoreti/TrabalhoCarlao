import type { Perfil } from '../../../shared/perfil';

/**
 * Usuário do sistema (identidade + credencial).
 * Coesão funcional: tudo aqui muda pelo mesmo motivo — política de identidade.
 * NÃO guarda dados de produtor (propriedade, município): isso é do módulo Produtores.
 */
export class Usuario {
  constructor(
    readonly id: string,
    readonly nome: string,
    readonly email: string,
    readonly senhaHash: string,
    readonly perfil: Perfil,
    readonly criadoEm: Date,
  ) {}

  /** Visão pública: nunca expõe o hash da senha. */
  paraVisaoPublica(): UsuarioPublico {
    return { id: this.id, nome: this.nome, email: this.email, perfil: this.perfil };
  }
}

export interface UsuarioPublico {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
}
