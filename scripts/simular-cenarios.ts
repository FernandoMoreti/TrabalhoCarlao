/**
 * npm run cenarios — CLIENTE HTTP que exercita a API que está rodando (npm run dev).
 *
 * Use dois terminais lado a lado na apresentação:
 *   terminal 1:  npm run dev        → mostra o que acontece DENTRO do sistema
 *   terminal 2:  npm run cenarios   → mostra o que o CLIENTE vê
 * Cada resposta traz o cabeçalho X-Correlacao-Id: procure esse ID no terminal 1
 * (ou no painel /painel) para ver todas as etapas daquela requisição.
 *
 * Opções:  --url=http://localhost:3000   --pausa=2500 (ms entre cenários)   --so=aprovado,recusado
 */
const argumento = (nome: string) => process.argv.find((a) => a.startsWith(`--${nome}=`))?.split('=').slice(1).join('=');
const BASE = argumento('url') ?? process.env.BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;
const PAUSA = Number(argumento('pausa') ?? 2500);
const SOMENTE = argumento('so')?.split(',');

const cor = (codigo: string) => (texto: string) => (process.stdout.isTTY && !process.env.NO_COLOR ? `\x1b[${codigo}m${texto}\x1b[0m` : texto);
const negrito = cor('1');
const fraco = cor('2');
const verde = cor('32');
const amarelo = cor('33');
const vermelho = cor('31');
const ciano = cor('36');
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Resposta {
  status: number;
  corpo: unknown;
  correlacao: string | null;
}

async function chamar(metodo: string, rota: string, corpo?: unknown, token?: string): Promise<Resposta> {
  const resposta = await fetch(`${BASE}${rota}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const texto = await resposta.text();
  let json: unknown = texto;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    /* corpo não-JSON */
  }
  const correlacao = resposta.headers.get('x-correlacao-id');
  const corStatus = resposta.status >= 500 ? vermelho : resposta.status >= 400 ? amarelo : verde;
  console.log(
    `   ${ciano(`${metodo.padEnd(4)} ${rota}`)}  →  ${negrito(corStatus(String(resposta.status)))}  ${fraco(`correlação ${correlacao ?? '—'}`)}`,
  );
  console.log(`   ${fraco(resumir(json))}`);
  return { status: resposta.status, corpo: json, correlacao };
}

function resumir(valor: unknown): string {
  const texto = JSON.stringify(valor, (chave, v) => (chave === 'token' && typeof v === 'string' ? `${v.slice(0, 16)}…` : v)) ?? '';
  const curto = texto.replace(/([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '$1…');
  return curto.length > 180 ? `${curto.slice(0, 179)}…` : curto;
}

function titulo(texto: string, explicacao: string): void {
  console.log('');
  console.log(negrito(`▶ ${texto}`));
  console.log(fraco(`  ${explicacao}`));
}

async function main(): Promise<void> {
  try {
    await fetch(`${BASE}/saude`);
  } catch {
    console.error(vermelho(`Não consegui falar com ${BASE}. Suba a API antes:  npm run dev`));
    process.exit(1);
  }
  console.log(negrito(`Cliente de demonstração → ${BASE}`));
  console.log(fraco('Acompanhe o terminal do servidor (npm run dev) ou o painel em /painel.'));

  const login = async (email: string, senha: string) => {
    const r = await chamar('POST', '/auth/login', { email, senha });
    if (r.status !== 200) throw new Error(`login de ${email} falhou (${r.status}). O servidor está com SEMEAR_DADOS ligado?`);
    return (r.corpo as { token: string }).token;
  };

  titulo('Login do comprador e vitrine', 'Autenticação emite o JWT; a vitrine (GET /produtos) é pública e é o caminho de leitura de maior volume.');
  const tokenComprador = await login('compras@sabordaterra.com', 'compras123');
  const vitrine = (await chamar('GET', '/produtos')).corpo as Array<{ produtoId: string; nome: string }>;
  const id = (prefixo: string) => vitrine.find((p) => p.nome.startsWith(prefixo))?.produtoId ?? 'inexistente';
  const [queijo, ovos, cafe] = [id('Queijo'), id('Ovos'), id('Café')];

  let ultimoPedido: string | undefined;
  const cenarios: Array<{ chave: string; titulo: string; explicacao: string; executar: () => Promise<unknown> }> = [
    {
      chave: 'aprovado',
      titulo: 'Cenário 1 — pedido com itens de DOIS produtores (pagamento aprovado)',
      explicacao: 'Esperado: 201 imediato; depois, em cascata: PedidoCriado → PagamentoAprovado → PedidoPago → EntregaAgendada.',
      executar: async () => {
        const r = await chamar(
          'POST',
          '/pedidos',
          { metodoPagamento: 'PIX', itens: [{ produtoId: queijo, quantidade: 2 }, { produtoId: ovos, quantidade: 3 }, { produtoId: cafe, quantidade: 1 }] },
          tokenComprador,
        );
        ultimoPedido = (r.corpo as { id?: string }).id;
        await esperar(400);
        if (ultimoPedido) {
          console.log(fraco('   …consultando de novo depois que os eventos foram processados (consistência eventual):'));
          await chamar('GET', `/pedidos/${ultimoPedido}`, undefined, tokenComprador);
        }
      },
    },
    {
      chave: 'recusado',
      titulo: 'Cenário 2 — pagamento RECUSADO (16 kg de café = R$ 1.040,00 > limite do gateway)',
      explicacao: 'Esperado: 201; depois PagamentoRecusado → PedidoCancelado → o Catálogo devolve o estoque (compensação).',
      executar: () => chamar('POST', '/pedidos', { metodoPagamento: 'CARTAO', itens: [{ produtoId: cafe, quantidade: 16 }] }, tokenComprador),
    },
    {
      chave: 'estoque',
      titulo: 'Cenário 3 — estoque insuficiente (999 dúzias de ovos)',
      explicacao: 'Esperado: 422. A fase 1 da reserva tudo-ou-nada falha → nenhum item é reservado e NENHUM evento é publicado.',
      executar: () =>
        chamar('POST', '/pedidos', { metodoPagamento: 'PIX', itens: [{ produtoId: queijo, quantidade: 1 }, { produtoId: ovos, quantidade: 999 }] }, tokenComprador),
    },
    {
      chave: 'semToken',
      titulo: 'Cenário 4 — sem token',
      explicacao: 'Esperado: 401. O middleware autenticar barra a requisição antes de chegar ao caso de uso.',
      executar: () => chamar('POST', '/pedidos', { metodoPagamento: 'PIX', itens: [{ produtoId: queijo, quantidade: 1 }] }),
    },
    {
      chave: 'perfil',
      titulo: 'Cenário 5 — produtor tentando comprar (perfil errado)',
      explicacao: 'Esperado: 403. Token válido, mas exigirPerfil(COMPRADOR) recusa o perfil PRODUTOR.',
      executar: async () => {
        const tokenProdutor = await login('maria@sitioboavista.com', 'queijo123');
        await chamar('POST', '/pedidos', { metodoPagamento: 'PIX', itens: [{ produtoId: queijo, quantidade: 1 }] }, tokenProdutor);
      },
    },
    {
      chave: 'invalido',
      titulo: 'Cenário 6 — dados inválidos',
      explicacao: 'Esperado: 400. O CriarPedidoRequest (Zod) rejeita método "BITCOIN" e lista de itens vazia.',
      executar: () => chamar('POST', '/pedidos', { metodoPagamento: 'BITCOIN', itens: [] }, tokenComprador),
    },
    {
      chave: 'relatorio',
      titulo: 'Cenário 7 — relatórios (ADMIN)',
      explicacao: 'Modelo de leitura CQRS, alimentado por PedidoPago. Só ADMIN acessa.',
      executar: async () => {
        const tokenAdmin = await login(process.env.ADMIN_EMAIL ?? 'admin@marketplace.local', process.env.ADMIN_SENHA ?? 'admin123');
        await chamar('GET', '/relatorios/vendas-por-produtor', undefined, tokenAdmin);
        await chamar('GET', '/relatorios/produtos-mais-vendidos', undefined, tokenAdmin);
      },
    },
  ];

  for (const cenario of cenarios.filter((c) => !SOMENTE || SOMENTE.includes(c.chave))) {
    await esperar(PAUSA);
    titulo(cenario.titulo, cenario.explicacao);
    await cenario.executar();
  }
  console.log('');
  console.log(verde('✔ Cenários executados. Veja a cascata completa no terminal do servidor ou em /painel.'));
}

main().catch((erro) => {
  console.error(vermelho(`Falha: ${erro instanceof Error ? erro.message : String(erro)}`));
  process.exit(1);
});
