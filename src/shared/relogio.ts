/**
 * Relógio injetável.
 *
 * CONASCÊNCIA TEMPORAL (decisão: MANTIDA e CONTROLADA) — ver catalogo/domain/Produto.ts
 * Regras que dependem do tempo (expiração da reserva de estoque em 15 min) NÃO
 * chamam `new Date()` diretamente: recebem um Relogio pelo construtor.
 * Assim o comportamento temporal é determinístico e testável (RelogioFixo),
 * e o "agora" vem de um único ponto configurável.
 */
export interface Relogio {
  agora(): Date;
}

/** Relógio real, usado em produção. */
export class RelogioSistema implements Relogio {
  agora(): Date {
    return new Date();
  }
}

/** Relógio controlável, usado em testes e na demonstração. */
export class RelogioFixo implements Relogio {
  private atual: Date;

  constructor(inicio: Date | string = '2026-11-26T12:00:00.000Z') {
    this.atual = new Date(inicio);
  }

  agora(): Date {
    return new Date(this.atual.getTime());
  }

  avancarMinutos(minutos: number): void {
    this.atual = new Date(this.atual.getTime() + minutos * 60_000);
  }

  definir(data: Date | string): void {
    this.atual = new Date(data);
  }
}
