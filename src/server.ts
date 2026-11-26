/**
 * Ponto de entrada da API REST.
 * Lê a configuração do ambiente (segredos FORA do código), escolhe o EventBus,
 * liga a observabilidade (terminal + painel web) e, em desenvolvimento, carrega
 * dados de demonstração.
 *
 * Variáveis de observabilidade:
 *   LOG_PAYLOADS=false      → esconde payloads/corpos no terminal
 *   LOG_EXPLICACOES=nenhum  → esconde as linhas 💡 didáticas
 *   PAINEL=false            → não monta o painel /painel
 *   SEMEAR_DADOS=false      → não carrega os dados de demonstração
 */
import { criarAplicacao, MANIFESTOS } from './app';
import { CONTAS_DEMO, semearDadosDemo } from './semente';
import type { EventBus } from './shared/events/EventBus';
import { EventBusEmMemoria } from './shared/events/EventBusEmMemoria';
import { EventBusRabbitMQ } from './shared/events/EventBusRabbitMQ';
import { TODOS_OS_EVENTOS } from './shared/events/eventos';
import { ImpressoraConsole } from './shared/observabilidade/ImpressoraConsole';
import { Rastreador } from './shared/observabilidade/Rastreador';
import { Perfil } from './shared/perfil';
import { RelogioSistema } from './shared/relogio';

const producao = process.env.NODE_ENV === 'production';
const ligado = (variavel: string | undefined, padrao: boolean) =>
  variavel === undefined ? padrao : !['false', '0', 'nao', 'não', 'desligado'].includes(variavel.toLowerCase());

async function iniciar(): Promise<void> {
  const porta = Number(process.env.PORT ?? 3000);
  const relogio = new RelogioSistema();
  const rastreador = new Rastreador();
  const impressora = new ImpressoraConsole({
    payloads: ligado(process.env.LOG_PAYLOADS, true),
    explicacoes: process.env.LOG_EXPLICACOES === 'nenhum' ? 'nenhum' : 'completo',
  });

  const segredoJwt = process.env.JWT_SECRET;
  if (!segredoJwt) {
    console.warn('⚠  JWT_SECRET não definido: usando segredo de desenvolvimento. NUNCA faça isso em produção.');
  }

  let eventBus: EventBus;
  let descricaoBus: string;
  if (process.env.EVENT_BUS === 'rabbitmq') {
    const url = process.env.RABBITMQ_URL ?? 'amqp://marketplace:marketplace@localhost:5672';
    eventBus = await EventBusRabbitMQ.conectar(url, { relogio });
    descricaoBus = `RabbitMQ (${url.replace(/\/\/.*@/, '//***@')})`;
  } else {
    // Falhas de consumidores já aparecem no log rastreado (✖), sem duplicar no console.
    eventBus = new EventBusEmMemoria(relogio, () => {});
    descricaoBus = 'em memória (EventEmitter + setImmediate)';
  }

  const comPainel = ligado(process.env.PAINEL, !producao);
  const semear = ligado(process.env.SEMEAR_DADOS, !producao);
  const emailAdmin = process.env.ADMIN_EMAIL ?? 'admin@marketplace.local';
  const senhaAdmin = process.env.ADMIN_SENHA ?? 'admin123';
  const contaAdmin = { perfil: Perfil.ADMIN, nome: 'Administrador', email: emailAdmin, senha: senhaAdmin };
  const sistema = criarAplicacao({
    relogio,
    eventBus,
    segredoJwt,
    rastreador,
    // As contas de demonstração só vão para o painel em desenvolvimento.
    painel: comPainel ? { contasDemo: semear ? [...CONTAS_DEMO, contaAdmin] : [] } : false,
  });

  imprimirBanner({ descricaoBus, rastreador });
  impressora.conectar(rastreador);

  // Administrador inicial (ADMIN não pode ser criado pelo endpoint público).
  await rastreador.executarFluxo(
    'Criação do administrador inicial',
    () => sistema.modulos.autenticacao.servico.registrar(contaAdmin),
    'admin-ini',
  );
  if (semear) await semearDadosDemo(sistema);

  const servidor = sistema.app.listen(porta, () => {
    const url = `http://localhost:${porta}`;
    console.log('');
    console.log('━'.repeat(110));
    console.log(`  ✅ Marketplace de Produtores Rurais ouvindo em ${url}`);
    if (comPainel) console.log(`  📺 PAINEL VISUAL (abra no navegador):   ${url}/painel`);
    console.log(`  ❤  Saúde:                               ${url}/saude`);
    console.log(`  🛡  Administrador:                       ${emailAdmin} / ${producao ? '***' : senhaAdmin}`);
    if (semear) {
      for (const conta of CONTAS_DEMO) {
        console.log(`  👤 ${conta.perfil.padEnd(10)} ${conta.nome.padEnd(28)} ${conta.email} / ${conta.senha}`);
      }
      console.log('');
      console.log('  ▶ Para gerar tráfego e ver os logs aqui:  npm run cenarios   (em outro terminal)');
      console.log('    ou clique nos botões de cenário no painel.');
    }
    console.log('━'.repeat(110));
  });

  const encerrar = async () => {
    servidor.close();
    await eventBus.fechar();
    process.exit(0);
  };
  process.on('SIGINT', encerrar);
  process.on('SIGTERM', encerrar);
}

function imprimirBanner({ descricaoBus, rastreador }: { descricaoBus: string; rastreador: Rastreador }): void {
  const { eventos, portas } = rastreador.topologia();
  const linhas = [
    '',
    '━'.repeat(110),
    '  MARKETPLACE DE PEQUENOS PRODUTORES RURAIS — monólito modular orientado a eventos (topologia broker)',
    '━'.repeat(110),
    `  EventBus: ${descricaoBus}`,
    '',
    '  Módulos (cada um só conhece o shared; comunicação por eventos ou por portas injetadas):',
    ...MANIFESTOS.map((m) => `    • ${m.nome.padEnd(13)} ${m.responsabilidade}`),
    '',
    '  Portas SÍNCRONAS (montadas no Composition Root, src/app.ts):',
    ...portas.map((p) => `    🔌 ${`${p.origem} ──► ${p.destino}`.padEnd(24)} ${p.porta} { ${p.metodos.join(', ')} }`),
    '',
    '  Topologia de EVENTOS (quem publica não sabe quem consome):',
    ...TODOS_OS_EVENTOS.map((evento) => {
      const publicadores = MANIFESTOS.filter((m) => m.publica.includes(evento)).map((m) => m.nome);
      const consumidores = eventos.find((e) => e.evento === evento)?.consumidores ?? [];
      return `    📣 ${evento.padEnd(19)} ${publicadores.join(', ').padEnd(11)} ⇢  ${consumidores.join(', ') || '(ninguém)'}`;
    }),
    '',
    '  Legenda do log:  ▶/◀ HTTP · 🔌 porta síncrona · 📣 evento publicado · 📥 entregue ao consumidor · ✔ concluído',
    '                   • decisão de negócio · [conceito] · 💡 explicação · 🏁 fim da cascata de um fluxo',
    '                   A coluna após a hora é o ID de CORRELAÇÃO: liga a requisição a todos os eventos que ela causou.',
  ];
  for (const linha of linhas) console.log(linha);
}

iniciar().catch((erro) => {
  console.error('Falha ao iniciar a API:', erro);
  process.exit(1);
});
