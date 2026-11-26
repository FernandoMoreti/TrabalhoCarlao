-- Um SCHEMA por módulo (ADR-003): nenhum módulo lê tabelas de outro.
-- Elimina o acoplamento por banco compartilhado e prepara a extração
-- de cada módulo como microsserviço (cada schema vira um banco próprio).
CREATE SCHEMA IF NOT EXISTS autenticacao;
CREATE SCHEMA IF NOT EXISTS produtores;
CREATE SCHEMA IF NOT EXISTS catalogo;
CREATE SCHEMA IF NOT EXISTS pedidos;
CREATE SCHEMA IF NOT EXISTS pagamentos;
CREATE SCHEMA IF NOT EXISTS logistica;
CREATE SCHEMA IF NOT EXISTS notificacoes;
CREATE SCHEMA IF NOT EXISTS relatorios;
