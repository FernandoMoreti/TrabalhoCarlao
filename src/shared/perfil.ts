/**
 * ─────────────────────────────────────────────────────────────────────────────
 * CONASCÊNCIA DE SIGNIFICADO/CONVENÇÃO → NOME  (decisão: ELIMINADA)
 * ─────────────────────────────────────────────────────────────────────────────
 * Tipo:        Significado (Convenção) — estática, forte.
 * Antes:       o perfil seria uma string solta ("admin", "ADMIN", "Admin"...) e
 *              cada módulo precisaria "saber" a grafia correta.
 * Decisão:     ELIMINADA. O perfil vira um enum: o significado passa a ser um
 *              NOME verificado pelo compilador (conascência de nome, a mais fraca).
 * Justificativa: um erro de digitação deixa de ser um bug silencioso de
 *              autorização e vira erro de compilação. O enum documenta todos
 *              os perfis possíveis em um único lugar.
 *
 * Fica em src/shared porque é usado pela camada HTTP (autorização) e pelo
 * módulo de autenticação: faz parte do "Shared Kernel" mínimo.
 */
export enum Perfil {
  PRODUTOR = 'PRODUTOR',
  COMPRADOR = 'COMPRADOR',
  ADMIN = 'ADMIN',
}
