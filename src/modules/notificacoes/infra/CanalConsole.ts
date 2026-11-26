import type { CanalNotificacao, Mensagem } from '../domain/CanalNotificacao';

/** Canal que "envia" escrevendo no console (ou em outra saída injetada, ex.: testes). */
export class CanalConsole implements CanalNotificacao {
  readonly nome = 'console';

  constructor(private readonly escrever: (linha: string) => void = (linha) => console.log(linha)) {}

  async enviar(mensagem: Mensagem): Promise<void> {
    this.escrever(`  ✉  [notificação → ${mensagem.destinatarioId.slice(0, 8)}] ${mensagem.assunto}: ${mensagem.texto}`);
  }
}
