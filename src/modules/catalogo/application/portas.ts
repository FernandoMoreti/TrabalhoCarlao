/**
 * PORTAS de que o Catálogo precisa (interfaces definidas por QUEM CONSOME).
 *
 * O Catálogo depende de Produtores apenas por esta interface. Quem a implementa
 * é decidido no Composition Root (src/app.ts): hoje, uma chamada em memória ao
 * ProdutorService; amanhã, um cliente REST para o microsserviço de Produtores —
 * sem mudar uma linha do Catálogo.
 */
export interface ProdutorResumo {
  produtorId: string;
  nome: string;
}

export interface ProdutoresApi {
  buscarPorUsuario(usuarioId: string): Promise<ProdutorResumo | null>;
}
