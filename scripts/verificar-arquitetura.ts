/**
 * npm run arquitetura
 * Executa a função de aptidão arquitetural. Sai com código 1 se houver violação
 * (pode ser usada como etapa obrigatória do pipeline de CI).
 */
import path from 'node:path';
import { formatarRelatorio, verificarArquitetura } from './arquitetura/verificador';

async function main(): Promise<void> {
  const raiz = path.resolve(process.cwd(), 'src');
  const resultado = await verificarArquitetura(raiz);

  console.log('\nFUNÇÃO DE APTIDÃO ARQUITETURAL — Marketplace de Produtores Rurais');
  console.log(`Módulos encontrados (${resultado.modulos.length}): ${resultado.modulos.join(', ')}\n`);
  console.log(formatarRelatorio(resultado));

  const regras: Array<[string, string]> = [
    ['R1', 'nenhum módulo importa outro módulo'],
    ['R2', 'shared não importa módulos'],
    ['R3', 'todo módulo tem index.ts, manifesto.ts e camadas'],
    ['R4', 'eventos declarados existem, são publicados e batem com o código'],
    ['R5', 'dependências síncronas sem ciclo'],
  ];
  console.log('\nRegras:');
  for (const [regra, descricao] of regras) {
    const qtd = resultado.violacoes.filter((v) => v.regra === regra).length;
    console.log(`  ${qtd === 0 ? '✔' : '✘'} ${regra} — ${descricao}${qtd ? ` (${qtd} violação(ões))` : ''}`);
  }

  if (resultado.violacoes.length > 0) {
    console.error(`\n✘ ${resultado.violacoes.length} violação(ões) arquitetural(is):`);
    for (const v of resultado.violacoes) console.error(`  [${v.regra}] ${v.descricao}`);
    process.exit(1);
  }
  console.log('\n✔ Arquitetura íntegra: 0 violações.\n');
}

main().catch((erro) => {
  console.error('Falha ao verificar a arquitetura:', erro);
  process.exit(1);
});
