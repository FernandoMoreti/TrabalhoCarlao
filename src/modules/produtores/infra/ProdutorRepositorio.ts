import type { Produtor } from '../domain/Produtor';

/** Repositório do módulo Produtores (schema "produtores"). */
export interface ProdutorRepositorio {
  salvar(produtor: Produtor): Promise<void>;
  buscarPorId(id: string): Promise<Produtor | null>;
  buscarPorUsuario(usuarioId: string): Promise<Produtor | null>;
  buscarPorDocumento(documento: string): Promise<Produtor | null>;
}

export class ProdutorRepositorioEmMemoria implements ProdutorRepositorio {
  private readonly porId = new Map<string, Produtor>();

  async salvar(produtor: Produtor): Promise<void> {
    this.porId.set(produtor.id, produtor);
  }

  async buscarPorId(id: string): Promise<Produtor | null> {
    return this.porId.get(id) ?? null;
  }

  async buscarPorUsuario(usuarioId: string): Promise<Produtor | null> {
    return [...this.porId.values()].find((p) => p.usuarioId === usuarioId) ?? null;
  }

  async buscarPorDocumento(documento: string): Promise<Produtor | null> {
    return [...this.porId.values()].find((p) => p.documento === documento) ?? null;
  }
}
