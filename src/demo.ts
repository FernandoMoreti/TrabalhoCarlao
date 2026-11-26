/**
 * Demonstração ponta a ponta (npm run demo).
 *
 * Cenário 1 (caminho feliz): pedido com itens de DOIS produtores →
 *   PedidoCriado → PagamentoAprovado → PedidoPago → (Catálogo baixa estoque ·
 *   Logística agenda entrega · Relatórios projeta · Notificações avisa) →
 *   EntregaAgendada → pedido EM_ENTREGA.
 * Cenário 2 (falha): pagamento recusado → pedido CANCELADO → estoque devolvido.
 *
 * Os logs rastreados (cada porta, evento e decisão de negócio) são impressos
 * entre as seções. Para ver só o resumo:  LOG_FLUXO=false npm run demo
 */
import { criarAplicacao } from './app';
import { CriarPedidoRequest, MetodoPagamento } from './modules/pedidos';
import { UnidadeMedida } from './modules/catalogo';
import { EventBusEmMemoria } from './shared/events/EventBusEmMemoria';
import { horaCompleta } from './shared/observabilidade/formatacao';
import { ImpressoraConsole } from './shared/observabilidade/ImpressoraConsole';
import { Rastreador } from './shared/observabilidade/Rastreador';
import { Perfil } from './shared/perfil';
import { RelogioSistema } from './shared/relogio';

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hora = (iso: string | Date) => horaCompleta(new Date(iso));
const titulo = (t: string) => console.log(`\n${'═'.repeat(78)}\n  ${t}\n${'═'.repeat(78)}`);
const secao = (t: string) => console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 74 - t.length))}`);

async function main(): Promise<void> {
  const relogio = new RelogioSistema();
  const eventBus = new EventBusEmMemoria(relogio);
  const rastreador = new Rastreador();
  if (process.env.LOG_FLUXO !== 'false') {
    new ImpressoraConsole({ explicacoes: process.env.LOG_EXPLICACOES === 'nenhum' ? 'nenhum' : 'completo' }).conectar(rastreador);
  }
  const { modulos } = criarAplicacao({ relogio, eventBus, rastreador, custoHash: 8, segredoJwt: 'segredo-da-demonstracao' });
  const { autenticacao, produtores, catalogo, pedidos, pagamentos, logistica, relatorios } = modulos;

  titulo('MARKETPLACE DE PEQUENOS PRODUTORES RURAIS — demonstração');

  // ── 1. Usuários e produtores ──────────────────────────────────────────────
  secao('1. Cadastro de usuários e produtores');
  const carga = await rastreador.executarFluxo('Carga de dados da demonstração', async () => {
  const uMaria = await autenticacao.servico.registrar({ nome: 'Maria Aparecida', email: 'maria@sitioboavista.com', senha: 'queijo123', perfil: Perfil.PRODUTOR });
  const uJoao = await autenticacao.servico.registrar({ nome: 'João Batista', email: 'joao@fazendaaltamogiana.com', senha: 'cafe1234', perfil: Perfil.PRODUTOR });
  await autenticacao.servico.registrar({ nome: 'Restaurante Sabor da Terra', email: 'compras@sabordaterra.com', senha: 'compras123', perfil: Perfil.COMPRADOR });
  await autenticacao.servico.registrar({ nome: 'Administrador', email: 'admin@marketplace.local', senha: 'admin123', perfil: Perfil.ADMIN });

  const maria = await produtores.servico.cadastrar(uMaria.id, { nome: 'Maria Aparecida', documento: '123.456.789-09', propriedade: 'Sítio Boa Vista', municipio: 'Franca', uf: 'SP' });
  const joao = await produtores.servico.cadastrar(uJoao.id, { nome: 'João Batista', documento: '12.345.678/0001-95', propriedade: 'Fazenda Alta Mogiana', municipio: 'Pedregulho', uf: 'SP' });
  const nomeProdutor = new Map([[maria.id, `${maria.nome} (${maria.propriedade})`], [joao.id, `${joao.nome} (${joao.propriedade})`]]);
  console.log(`  • ${maria.nome} — ${maria.propriedade}, ${maria.municipio}/${maria.uf} [${maria.tipoDocumento} ${maria.documentoMascarado()}]`);
  console.log(`  • ${joao.nome} — ${joao.propriedade}, ${joao.municipio}/${joao.uf} [${joao.tipoDocumento} ${joao.documentoMascarado()}]`);
  await eventBus.aguardarProcessamento(); // boas-vindas (ProdutorCadastrado → Notificações)

  // ── 2. Catálogo ───────────────────────────────────────────────────────────
  secao('2. Produtos anunciados');
  const queijo = await catalogo.servico.cadastrarProduto(uMaria.id, { nome: 'Queijo Minas Frescal', categoria: 'Laticínios', unidade: UnidadeMedida.KG, preco: 38.5, estoque: 20 });
  const ovos = await catalogo.servico.cadastrarProduto(uMaria.id, { nome: 'Ovos Caipira', categoria: 'Ovos', unidade: UnidadeMedida.DUZIA, preco: 14, estoque: 50 });
  const cafe = await catalogo.servico.cadastrarProduto(uJoao.id, { nome: 'Café Especial', categoria: 'Café', unidade: UnidadeMedida.KG, preco: 65, estoque: 30 });
  for (const p of [queijo, ovos, cafe]) {
    console.log(`  • ${p.nome.padEnd(22)} ${reais(p.preco).padStart(10)}/${p.unidade.padEnd(6)} estoque ${String(p.estoque).padStart(3)}  — ${nomeProdutor.get(p.produtorId)}`);
  }

  // ── 3. Autenticação ───────────────────────────────────────────────────────
  secao('3. Login do comprador (JWT)');
  const { token } = await autenticacao.servico.login({ email: 'compras@sabordaterra.com', senha: 'compras123' });
  const comprador = autenticacao.validarToken(token);
  console.log(`  token: ${token.slice(0, 32)}…  →  perfil ${comprador.perfil}`);
  return { queijo, ovos, cafe, comprador, nomeProdutor };
  }, 'demo-ini');
  const { queijo, ovos, cafe, comprador, nomeProdutor } = carga;
  await eventBus.aguardarProcessamento();

  const imprimirEstoque = async (rotulo: string) => {
    console.log(`  ${rotulo}`);
    for (const id of [queijo.produtoId, ovos.produtoId, cafe.produtoId]) {
      const p = await catalogo.servico.obterProduto(id);
      console.log(`    ${p.nome.padEnd(22)} físico ${String(p.estoque).padStart(3)} | disponível ${String(p.estoqueDisponivel).padStart(3)} | reservado ${String(p.estoque - p.estoqueDisponivel).padStart(3)}`);
    }
  };

  // ── 4. Cenário 1: caminho feliz ───────────────────────────────────────────
  titulo('CENÁRIO 1 — pedido com itens de DOIS produtores (pagamento aprovado)');
  const inicioEventos = eventBus.publicados.length;
  const pedido = await rastreador.executarFluxo('Cenário 1: comprador cria pedido (PIX, 2 produtores)', () => pedidos.servico.criarPedido(
    new CriarPedidoRequest({
      compradorId: comprador.usuarioId,
      metodoPagamento: MetodoPagamento.PIX,
      itens: [
        { produtoId: queijo.produtoId, quantidade: 2 },
        { produtoId: ovos.produtoId, quantidade: 3 },
        { produtoId: cafe.produtoId, quantidade: 1 },
      ],
    }),
  ), 'cenario1');
  console.log(`  Pedido ${pedido.id.slice(0, 8)} criado → resposta imediata ao comprador (HTTP 201)`);
  console.log(`  Status logo após criar: ${pedido.status}   total ${reais(pedido.valorTotal)}`);
  await imprimirEstoque('Estoque com a RESERVA (expira em 15 min):');

  secao('Processamento assíncrono (eventos)');
  await eventBus.aguardarProcessamento();
  for (const e of eventBus.publicados.slice(inicioEventos)) {
    console.log(`  ⚡ ${hora(e.ocorridoEm)}  ${e.nome.padEnd(18)} v${e.versao}  id=${e.id.slice(0, 8)}`);
  }

  const final = await pedidos.servico.obter(pedido.id);
  secao('Resultado');
  console.log(`  Status final: ${final.status}`);
  console.log('  Histórico de status:');
  for (const h of final.historico) console.log(`    ${hora(h.em)}  ${h.status.padEnd(22)} ${h.observacao ? `(${h.observacao.replace(/([0-9a-f]{8})-[0-9a-f-]{27}/, '$1')})` : ''}`);
  console.log('  Itens:');
  for (const i of final.itens) console.log(`    ${String(i.quantidade).padStart(2)} ${i.unidade.padEnd(6)} ${i.nomeProduto.padEnd(22)} × ${reais(i.precoUnitario).padStart(9)} = ${reais(i.subtotal).padStart(10)}`);
  console.log(`    ${'TOTAL'.padEnd(55)}${reais(final.valorTotal).padStart(10)}`);

  const pagamento = await pagamentos.servico.consultarPorPedido(pedido.id);
  secao(`Pagamento ${pagamento.status} — repasses por produtor (taxa da plataforma 5%)`);
  for (const r of pagamento.repasses) {
    console.log(`  • ${(nomeProdutor.get(r.produtorId) ?? r.produtorId).padEnd(38)} bruto ${reais(r.valorBruto).padStart(10)}  taxa ${reais(r.taxaPlataforma).padStart(8)}  líquido ${reais(r.valorLiquido).padStart(10)}`);
  }

  const entrega = await logistica.servico.consultarPorPedido(pedido.id);
  secao('Entrega');
  console.log(`  Frete ${reais(entrega.valorFrete)} (R$ 12,00 + R$ 1,50 × 6 unidades) · prazo ${entrega.prazoDias} dias · previsão ${entrega.previsaoEntrega.toISOString().slice(0, 10)}`);

  secao('Estoque após a baixa definitiva');
  await imprimirEstoque('(reserva convertida em baixa pelo evento PedidoPago)');

  secao('Relatórios (modelo de leitura CQRS)');
  console.log('  Vendas por produtor:');
  for (const v of await relatorios.servico.vendasPorProdutor()) {
    console.log(`    ${(nomeProdutor.get(v.produtorId) ?? v.produtorId).padEnd(38)} ${reais(v.totalVendido).padStart(10)}  em ${v.quantidadePedidos} pedido(s)`);
  }
  console.log('  Produtos mais vendidos:');
  for (const p of await relatorios.servico.produtosMaisVendidos()) {
    console.log(`    ${p.nomeProduto.padEnd(22)} ${String(p.quantidadeVendida).padStart(3)} ${p.unidade.padEnd(6)} receita ${reais(p.receita).padStart(10)}`);
  }

  // ── 5. Cenário 2: falha ───────────────────────────────────────────────────
  titulo('CENÁRIO 2 — pagamento RECUSADO (16 kg de café = R$ 1.040,00 > limite R$ 1.000)');
  const inicioFalha = eventBus.publicados.length;
  const pedidoGrande = await rastreador.executarFluxo('Cenário 2: pedido de R$ 1.040,00 no cartão', () => pedidos.servico.criarPedido(
    new CriarPedidoRequest({
      compradorId: comprador.usuarioId,
      metodoPagamento: MetodoPagamento.CARTAO,
      itens: [{ produtoId: cafe.produtoId, quantidade: 16 }],
    }),
  ), 'cenario2');
  const cafeReservado = await catalogo.servico.obterProduto(cafe.produtoId);
  console.log(`  Pedido ${pedidoGrande.id.slice(0, 8)} criado: ${reais(pedidoGrande.valorTotal)} · status ${pedidoGrande.status}`);
  console.log(`  Café — disponível COM a reserva: ${cafeReservado.estoqueDisponivel} kg (físico ${cafeReservado.estoque} kg)`);

  await eventBus.aguardarProcessamento();
  for (const e of eventBus.publicados.slice(inicioFalha)) {
    console.log(`  ⚡ ${hora(e.ocorridoEm)}  ${e.nome.padEnd(18)} v${e.versao}  id=${e.id.slice(0, 8)}`);
  }
  const cancelado = await pedidos.servico.obter(pedidoGrande.id);
  const cafeDevolvido = await catalogo.servico.obterProduto(cafe.produtoId);
  console.log(`  Status final: ${cancelado.status} — ${cancelado.motivoCancelamento}`);
  console.log(`  Histórico: ${cancelado.historico.map((h) => h.status).join(' → ')}`);
  console.log(`  Café — disponível APÓS o cancelamento: ${cafeDevolvido.estoqueDisponivel} kg  ✔ estoque devolvido`);

  console.log(`\n  Falhas de consumidores registradas no EventBus: ${eventBus.falhas.length}`);
  console.log('  Demonstração concluída.\n');
  await eventBus.fechar();
}

main().catch((erro) => {
  console.error('Falha na demonstração:', erro);
  process.exit(1);
});
