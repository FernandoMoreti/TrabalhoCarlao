export enum StatusEntrega {
  AGENDADA = 'AGENDADA',
}

/** Entrega agendada. Logística NÃO conhece pagamentos nem estoque. */
export interface Entrega {
  id: string;
  pedidoId: string;
  compradorId: string;
  valorFrete: number;
  prazoDias: number;
  previsaoEntrega: Date;
  status: StatusEntrega;
  agendadaEm: Date;
}
