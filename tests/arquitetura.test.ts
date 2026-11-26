import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { verificarArquitetura } from '../scripts/arquitetura/verificador';

describe('Função de aptidão arquitetural', () => {
  it('o projeto real tem ZERO violações e as métricas Ca/Ce/I esperadas', async () => {
    const resultado = await verificarArquitetura(path.resolve(__dirname, '../src'));

    expect(resultado.violacoes).toEqual([]);
    expect(resultado.modulos).toEqual([
      'autenticacao', 'catalogo', 'logistica', 'notificacoes', 'pagamentos', 'pedidos', 'produtores', 'relatorios',
    ]);

    const metrica = (nome: string) => resultado.metricas.find((m) => m.modulo === nome)!;
    // Princípio das Dependências Estáveis: Pedidos (I=1) → Catálogo (I=0,5) → Produtores (I=0)
    expect(metrica('pedidos')).toMatchObject({ ca: 0, ce: 1, instabilidade: 1 });
    expect(metrica('catalogo')).toMatchObject({ ca: 1, ce: 1, instabilidade: 0.5 });
    expect(metrica('produtores')).toMatchObject({ ca: 1, ce: 0, instabilidade: 0 });
    expect(metrica('notificacoes').escuta).toHaveLength(5);
  });

  it('detecta violações em um projeto propositalmente quebrado (R1 a R5)', async () => {
    const resultado = await verificarArquitetura(path.resolve(__dirname, 'fixtures/arquitetura-violada/src'));
    const regras = new Set(resultado.violacoes.map((v) => v.regra));

    expect(regras).toEqual(new Set(['R1', 'R2', 'R3', 'R4', 'R5']));
    expect(resultado.violacoes.some((v) => v.regra === 'R1' && v.descricao.includes('beta'))).toBe(true);
    expect(resultado.violacoes.some((v) => v.regra === 'R5' && v.descricao.includes('ciclo'))).toBe(true);
  });
});
