import type { Usuario } from '../domain/Usuario';

/**
 * Repositório do módulo Autenticação (schema "autenticacao").
 * Interface + implementação em memória. Trocar por PostgreSQL = novo adaptador,
 * sem mudar o serviço (inversão de dependência).
 */
export interface UsuarioRepositorio {
  salvar(usuario: Usuario): Promise<void>;
  buscarPorId(id: string): Promise<Usuario | null>;
  buscarPorEmail(email: string): Promise<Usuario | null>;
}

export class UsuarioRepositorioEmMemoria implements UsuarioRepositorio {
  private readonly porId = new Map<string, Usuario>();

  async salvar(usuario: Usuario): Promise<void> {
    this.porId.set(usuario.id, usuario);
  }

  async buscarPorId(id: string): Promise<Usuario | null> {
    return this.porId.get(id) ?? null;
  }

  async buscarPorEmail(email: string): Promise<Usuario | null> {
    const alvo = email.toLowerCase();
    for (const usuario of this.porId.values()) {
      if (usuario.email === alvo) return usuario;
    }
    return null;
  }
}
