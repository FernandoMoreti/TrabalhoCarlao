import jwt, { type SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { ErroNaoAutenticado } from '../../../shared/erros';
import type { UsuarioAutenticado } from '../../../shared/http/seguranca';
import { Perfil } from '../../../shared/perfil';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * CONASCÊNCIA DE ALGORITMO  (decisão: MANTIDA e LOCALIZADA)
 * ─────────────────────────────────────────────────────────────────────────────
 * Tipo:        Algoritmo — estática, uma das formas MAIS FORTES.
 * Onde:        quem GERA e quem VALIDA o token precisam usar exatamente o mesmo
 *              algoritmo (HMAC-SHA256) e o mesmo segredo.
 * Decisão:     MANTIDA (é necessária), mas com LOCALIDADE MÁXIMA: geração e
 *              validação ficam NESTA classe, e o algoritmo é uma constante única.
 *              A camada HTTP recebe só a função `validarToken`; não conhece nem o
 *              algoritmo nem o segredo.
 * Justificativa: pela regra de localidade, conascência forte é aceitável quando
 *              fica dentro de uma única fronteira. Trocar para RS256 (chaves
 *              assimétricas) altera UM arquivo.
 */
const ALGORITMO = 'HS256' as const;

const ConteudoToken = z.object({
  sub: z.string().min(1),
  email: z.string().email(),
  perfil: z.nativeEnum(Perfil),
});

export class TokenService {
  constructor(
    private readonly segredo: string,
    private readonly expiracao: SignOptions['expiresIn'] = '1h',
  ) {
    if (!segredo || segredo.length < 8) {
      throw new Error('O segredo do JWT precisa ter ao menos 8 caracteres');
    }
  }

  gerar(usuario: UsuarioAutenticado): string {
    return jwt.sign({ email: usuario.email, perfil: usuario.perfil }, this.segredo, {
      algorithm: ALGORITMO,
      subject: usuario.usuarioId,
      expiresIn: this.expiracao,
    });
  }

  validar(token: string): UsuarioAutenticado {
    let decodificado: unknown;
    try {
      // `algorithms` fixo impede o ataque de troca de algoritmo ("alg: none").
      decodificado = jwt.verify(token, this.segredo, { algorithms: [ALGORITMO] });
    } catch {
      throw new ErroNaoAutenticado('Token inválido, adulterado ou expirado');
    }
    const conteudo = ConteudoToken.safeParse(decodificado);
    if (!conteudo.success) throw new ErroNaoAutenticado('Token com conteúdo inválido');
    return { usuarioId: conteudo.data.sub, email: conteudo.data.email, perfil: conteudo.data.perfil };
  }
}
