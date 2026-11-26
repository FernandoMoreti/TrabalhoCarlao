import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ErroConflito, ErroNaoEncontrado, ErroValidacao } from '../../../shared/erros';
import type { EventBus } from '../../../shared/events/EventBus';
import { Eventos } from '../../../shared/events/eventos';
import { DIARIO_SILENCIOSO, type Diario } from '../../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../../shared/relogio';
import { Produtor, UFS } from '../domain/Produtor';
import type { ProdutorRepositorio } from '../infra/ProdutorRepositorio';

export const CadastrarProdutorRequest = z.object({
  nome: z.string().trim().min(2),
  documento: z.string().trim().min(11, 'Informe CPF ou CNPJ'),
  propriedade: z.string().trim().min(2),
  municipio: z.string().trim().min(2),
  uf: z.string().trim().toUpperCase().pipe(z.enum(UFS)),
});
export type CadastrarProdutorRequest = z.input<typeof CadastrarProdutorRequest>;

export class ProdutorService {
  constructor(
    private readonly repositorio: ProdutorRepositorio,
    private readonly eventBus: EventBus,
    private readonly relogio: Relogio,
    private readonly diario: Diario = DIARIO_SILENCIOSO,
  ) {}

  async cadastrar(usuarioId: string, dados: CadastrarProdutorRequest): Promise<Produtor> {
    const entrada = CadastrarProdutorRequest.safeParse(dados);
    if (!entrada.success) throw ErroValidacao.deZod(entrada.error, 'Dados do produtor inválidos');

    if (await this.repositorio.buscarPorUsuario(usuarioId)) {
      throw new ErroConflito('Este usuário já possui cadastro de produtor');
    }
    const produtor = new Produtor({ id: randomUUID(), usuarioId, cadastradoEm: this.relogio.agora(), ...entrada.data });
    if (await this.repositorio.buscarPorDocumento(produtor.documento)) {
      throw new ErroConflito('Documento já cadastrado para outro produtor');
    }
    await this.repositorio.salvar(produtor);
    this.diario.registrar(
      `Produtor ${produtor.nome} cadastrado — ${produtor.propriedade}, ${produtor.municipio}/${produtor.uf} (${produtor.tipoDocumento} ${produtor.documentoMascarado()})`,
      { nivel: 'sucesso' },
    );

    // Notificações (boas-vindas) reage a este evento; Produtores não sabe disso.
    await this.eventBus.publicar(Eventos.ProdutorCadastrado, {
      produtorId: produtor.id,
      usuarioId: produtor.usuarioId,
      nome: produtor.nome,
      municipio: produtor.municipio,
      uf: produtor.uf,
    });
    return produtor;
  }

  async buscarPorId(id: string): Promise<Produtor> {
    const produtor = await this.repositorio.buscarPorId(id);
    if (!produtor) throw new ErroNaoEncontrado('Produtor não encontrado');
    return produtor;
  }

  /** Usado pela PORTA que o Catálogo consome (injetada no Composition Root). */
  buscarPorUsuario(usuarioId: string): Promise<Produtor | null> {
    return this.repositorio.buscarPorUsuario(usuarioId);
  }
}
