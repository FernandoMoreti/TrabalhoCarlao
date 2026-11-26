/** Mensagem pronta para envio. */
export interface Mensagem {
  destinatarioId: string;
  assunto: string;
  texto: string;
}

export interface Notificacao extends Mensagem {
  id: string;
  evento: string;
  canal: string;
  enviadaEm: Date;
}

/**
 * Porta de saída para um canal (e-mail, SMS, WhatsApp...).
 * Adicionar WhatsApp = nova implementação desta interface; nenhum outro módulo muda.
 */
export interface CanalNotificacao {
  readonly nome: string;
  enviar(mensagem: Mensagem): Promise<void>;
}
