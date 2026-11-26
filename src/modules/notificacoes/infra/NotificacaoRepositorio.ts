import type { Notificacao } from '../domain/CanalNotificacao';

/** Histórico de notificações enviadas (schema "notificacoes"). */
export interface NotificacaoRepositorio {
  salvar(notificacao: Notificacao): Promise<void>;
  listarPorDestinatario(destinatarioId: string): Promise<Notificacao[]>;
  listar(): Promise<Notificacao[]>;
}

export class NotificacaoRepositorioEmMemoria implements NotificacaoRepositorio {
  private readonly itens: Notificacao[] = [];

  async salvar(notificacao: Notificacao): Promise<void> {
    this.itens.push(notificacao);
  }

  async listarPorDestinatario(destinatarioId: string): Promise<Notificacao[]> {
    return this.itens.filter((n) => n.destinatarioId === destinatarioId);
  }

  async listar(): Promise<Notificacao[]> {
    return [...this.itens];
  }
}
