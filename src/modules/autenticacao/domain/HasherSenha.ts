/**
 * Porta para o algoritmo de hash de senha.
 * O domínio depende da abstração; a implementação (bcrypt) fica em infra/.
 */
export interface HasherSenha {
  gerarHash(senha: string): Promise<string>;
  comparar(senha: string, hash: string): Promise<boolean>;
}
