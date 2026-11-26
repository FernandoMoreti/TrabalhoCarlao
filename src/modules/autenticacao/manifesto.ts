/**
 * Manifesto do módulo: declara responsabilidade, dependências síncronas (portas)
 * e eventos. É lido pela função de aptidão (scripts/verificar-arquitetura.ts).
 */
export const manifesto = {
  nome: 'autenticacao',
  responsabilidade: 'Credenciais, hash de senha, perfis e emissão/validação de tokens JWT.',
  dependeDe: [] as string[],
  publica: [] as string[],
  escuta: [] as string[],
};
