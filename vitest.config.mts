import { defineConfig } from 'vitest/config';

// Execute os testes com `npm test` (scripts/testar.mjs), que contorna um problema
// do Vitest 4 no Windows quando o terminal abre o projeto como "c:\..." (drive minúsculo).
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000,
  },
});
