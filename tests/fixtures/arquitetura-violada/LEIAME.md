# Fixture: arquitetura propositalmente violada

Usada por `tests/arquitetura.test.ts` para provar que a função de aptidão
DETECTA cada regra quebrada. Não é compilada nem executada (só lida).

- R1: `alfa/domain/regra.ts` importa arquivo do módulo `beta`
- R2: `shared/util.ts` importa um módulo
- R3: `gama` não tem `manifesto.ts`; `alfa`/`beta` não têm todas as camadas
- R4: `beta` escuta o evento inexistente `Fantasma`
- R5: `alfa` → `beta` → `alfa` (ciclo)
