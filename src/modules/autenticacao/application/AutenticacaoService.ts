import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ErroConflito, ErroNaoAutenticado, ErroValidacao } from '../../../shared/erros';
import type { UsuarioAutenticado } from '../../../shared/http/seguranca';
import { Perfil } from '../../../shared/perfil';
import { DIARIO_SILENCIOSO, type Diario } from '../../../shared/observabilidade/Rastreador';
import type { Relogio } from '../../../shared/relogio';
import type { HasherSenha } from '../domain/HasherSenha';
import { Usuario, type UsuarioPublico } from '../domain/Usuario';
import type { UsuarioRepositorio } from '../infra/UsuarioRepositorio';
import type { TokenService } from './TokenService';

/** DTO de registro (conascência de nome: campos nomeados, validados em um só lugar). */
export const RegistrarUsuarioRequest = z.object({
  nome: z.string().trim().min(2, 'Nome muito curto'),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  senha: z.string().min(6, 'A senha deve ter ao menos 6 caracteres'),
  perfil: z.nativeEnum(Perfil),
});
export type RegistrarUsuarioRequest = z.infer<typeof RegistrarUsuarioRequest>;

export const LoginRequest = z.object({
  email: z.string().trim().toLowerCase().email(),
  senha: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export interface ResultadoLogin {
  token: string;
  usuario: UsuarioPublico;
}

export class AutenticacaoService {
  constructor(
    private readonly repositorio: UsuarioRepositorio,
    private readonly hasher: HasherSenha,
    private readonly tokens: TokenService,
    private readonly relogio: Relogio,
    private readonly diario: Diario = DIARIO_SILENCIOSO,
  ) {}

  async registrar(dados: RegistrarUsuarioRequest): Promise<UsuarioPublico> {
    const entrada = RegistrarUsuarioRequest.safeParse(dados);
    if (!entrada.success) throw ErroValidacao.deZod(entrada.error, 'Dados de registro inválidos');
    const { nome, email, senha, perfil } = entrada.data;

    if (await this.repositorio.buscarPorEmail(email)) {
      throw new ErroConflito('Já existe um usuário com este e-mail');
    }
    const usuario = new Usuario(randomUUID(), nome, email, await this.hasher.gerarHash(senha), perfil, this.relogio.agora());
    await this.repositorio.salvar(usuario);
    this.diario.registrar(`Usuário ${email} registrado com perfil ${perfil} (senha guardada só como hash bcrypt)`, { nivel: 'sucesso' });
    return usuario.paraVisaoPublica();
  }

  async login(dados: LoginRequest): Promise<ResultadoLogin> {
    const entrada = LoginRequest.safeParse(dados);
    if (!entrada.success) throw ErroValidacao.deZod(entrada.error, 'Dados de login inválidos');

    const usuario = await this.repositorio.buscarPorEmail(entrada.data.email);
    // Mesma mensagem para e-mail inexistente e senha errada (não revela quem existe).
    if (!usuario || !(await this.hasher.comparar(entrada.data.senha, usuario.senhaHash))) {
      this.diario.registrar(`Login recusado para ${entrada.data.email} (mesma mensagem para e-mail inexistente e senha errada)`, {
        nivel: 'aviso',
      });
      throw new ErroNaoAutenticado('Credenciais inválidas');
    }
    const token = this.tokens.gerar({ usuarioId: usuario.id, email: usuario.email, perfil: usuario.perfil });
    this.diario.registrar(`Login OK: JWT emitido para ${usuario.email} (perfil ${usuario.perfil})`, {
      conceito: 'Conascência de algoritmo',
      explicacao: 'Gerar e validar o token exigem o MESMO algoritmo (HS256) e o mesmo segredo. Isso fica confinado ao TokenService; a camada HTTP só recebe a função validarToken.',
      nivel: 'sucesso',
    });
    return { token, usuario: usuario.paraVisaoPublica() };
  }

  /** Função exposta (via index.ts) para a camada HTTP. Síncrona e sem I/O. */
  validarToken(token: string): UsuarioAutenticado {
    return this.tokens.validar(token);
  }
}
