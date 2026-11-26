import { randomUUID } from 'node:crypto';
import type { PayloadDe } from '../../../shared/events/contratos';
import type { Relogio } from '../../../shared/relogio';
import type { CanalNotificacao, Mensagem, Notificacao } from '../domain/CanalNotificacao';
import { MODELOS_MENSAGEM, type EventoNotificavel } from '../domain/modelosMensagem';
import type { NotificacaoRepositorio } from '../infra/NotificacaoRepositorio';

/**
 * Consumidor puro: transforma eventos em mensagens. Não contém regra de negócio
 * de nenhum outro domínio. Se o provedor de SMS cair, as VENDAS continuam
 * (a falha fica isolada neste consumidor).
 */
export class NotificacaoService {
  constructor(
    private readonly canal: CanalNotificacao,
    private readonly repositorio: NotificacaoRepositorio,
    private readonly relogio: Relogio,
  ) {}

  async notificar<N extends EventoNotificavel>(evento: N, payload: PayloadDe<N>): Promise<Notificacao> {
    // O mapa é tipado por evento; aqui o TS não consegue correlacionar N com a chave, daí o cast.
    const modelo = MODELOS_MENSAGEM[evento] as unknown as (p: PayloadDe<N>) => Mensagem;
    const mensagem = modelo(payload);
    await this.canal.enviar(mensagem);
    const notificacao: Notificacao = {
      id: randomUUID(),
      evento,
      canal: this.canal.nome,
      enviadaEm: this.relogio.agora(),
      ...mensagem,
    };
    await this.repositorio.salvar(notificacao);
    return notificacao;
  }

  listarDoUsuario(usuarioId: string): Promise<Notificacao[]> {
    return this.repositorio.listarPorDestinatario(usuarioId);
  }

  listarTodas(): Promise<Notificacao[]> {
    return this.repositorio.listar();
  }
}
