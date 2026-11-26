/**
 * Lançador do Vitest (npm test).
 *
 * No Windows, quando o terminal abre o projeto como "c:\..." (drive em minúsculo,
 * comum no terminal do VS Code), o Vitest 4 carrega o próprio runner duas vezes
 * e todos os testes falham com "failed to find the current suite".
 * Aqui o Vitest é iniciado em um processo filho cujo diretório de trabalho tem o
 * drive em MAIÚSCULO, o que mantém um único caminho para cada módulo.
 * Em Linux/macOS o comportamento é idêntico a `vitest run`.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const raiz = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const cliVitest = path.join(raiz, 'node_modules', 'vitest', 'vitest.mjs');

const resultado = spawnSync(process.execPath, [cliVitest, 'run', ...process.argv.slice(2)], {
  cwd: raiz,
  stdio: 'inherit',
});

process.exit(resultado.status ?? 1);
