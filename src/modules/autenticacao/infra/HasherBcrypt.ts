import bcrypt from 'bcryptjs';
import type { HasherSenha } from '../domain/HasherSenha';

/** Adaptador bcrypt. O custo é configurável (testes usam custo baixo para rodar rápido). */
export class HasherBcrypt implements HasherSenha {
  constructor(private readonly custo = 10) {}

  gerarHash(senha: string): Promise<string> {
    return bcrypt.hash(senha, this.custo);
  }

  comparar(senha: string, hash: string): Promise<boolean> {
    return bcrypt.compare(senha, hash);
  }
}
