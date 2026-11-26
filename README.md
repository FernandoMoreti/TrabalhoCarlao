# Marketplace de Pequenos Produtores Rurais

**Protótipo arquitetural** de um marketplace que conecta pequenos produtores rurais diretamente a compradores (consumidores finais, restaurantes e mercados locais), com foco em **escalabilidade**.

Trabalho acadêmico de Arquitetura de Software (**Uni-FACEF** · Departamento de Computação · 6º semestre · Prof. Carlos Alberto Lucas) baseado em *Fundamentos da Arquitetura de Software* (Mark Richards e Neal Ford). O objetivo é **evidenciar no código** os conceitos de **coesão**, **acoplamento** e **conascência**.

**Equipe (trio):** Fernando Moreti Bolela e Silva (RA 25644) · Kaique Campos de Oliveira (RA 25452) · Vinícius Panonko Ribeiro (RA 25796)

> Documento arquitetural completo: [docs/DOCUMENTO_ARQUITETURAL.pdf](docs/DOCUMENTO_ARQUITETURAL.pdf) · versão Markdown: [docs/ARQUITETURA.md](docs/ARQUITETURA.md)

---

## Visão geral

| | |
|---|---|
| **Estilo** | Monólito modular + orientado a eventos (topologia *broker*), preparado para extração de microsserviços |
| **Módulos** | 8: autenticacao, produtores, catalogo, pedidos, pagamentos, logistica, notificacoes, relatorios |
| **Comunicação** | Assíncrona por **eventos** (`EventBus`) e síncrona só por **portas** (interfaces) injetadas |
| **Composition Root** | [src/app.ts](src/app.ts) é o único arquivo que conhece todos os módulos |
| **Função de aptidão** | `npm run arquitetura` impede imports entre módulos, ciclos e eventos órfãos, e calcula Ca/Ce/I |
| **Stack** | Node.js 20+, TypeScript (strict), Express, Zod, jsonwebtoken, bcryptjs, amqplib, Vitest, tsx |

Roda **sem Docker**: EventBus e repositórios ficam em memória. O `docker-compose.yml` (RabbitMQ + PostgreSQL) é opcional e representa a fase 2 da evolução.

---

## Como rodar

```bash
npm install
npm run dev            # API em http://localhost:3000 + PAINEL VISUAL em http://localhost:3000/painel
npm run cenarios       # (outro terminal) cliente HTTP que dispara 7 cenários contra a API do dev
npm run demo           # fluxo completo no terminal, com todos os logs rastreados
npm test               # 30 testes automatizados (Vitest)
npm run arquitetura    # função de aptidão: regras R1–R5 + tabela Ca/Ce/I
npm run build && npm start   # versão compilada (dist/)
```

> `npm test` usa o lançador [scripts/testar.mjs](scripts/testar.mjs), que contorna um problema do Vitest 4 no Windows quando o terminal abre o projeto como `c:\` (drive em minúsculo). Rode os testes por `npm test`, e não por `npx vitest` direto.

Variáveis de ambiente (ver [.env.example](.env.example)): `PORT`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_SENHA`, `EVENT_BUS` (`memoria` | `rabbitmq`), `RABBITMQ_URL` e as de observabilidade (`LOG_PAYLOADS`, `LOG_EXPLICACOES`, `PAINEL`, `SEMEAR_DADOS`), descritas em [Ambiente de desenvolvimento](#ambiente-de-desenvolvimento-logs-didáticos-e-painel-visual).

Com RabbitMQ real (opcional):

```bash
docker compose up -d
EVENT_BUS=rabbitmq npm run dev
```

### Rotas REST

| Método | Rota | Acesso |
|---|---|---|
| POST | `/auth/registrar` | público (somente PRODUTOR ou COMPRADOR) |
| POST | `/auth/login` | público |
| POST | `/produtores` | PRODUTOR |
| GET | `/produtores/:id` | público (documento mascarado) |
| GET | `/produtos` | público (`?categoria=`, `?produtorId=`) |
| POST | `/produtos` | PRODUTOR (com cadastro de produtor) |
| POST | `/pedidos` | COMPRADOR |
| GET | `/pedidos/:id` | autenticado: dono do pedido ou ADMIN |
| GET | `/relatorios/vendas-por-produtor` | ADMIN |
| GET | `/relatorios/produtos-mais-vendidos` | ADMIN |
| GET | `/pagamentos/pedido/:pedidoId` | ADMIN (repasses) |
| GET | `/entregas/pedido/:pedidoId` | autenticado: dono ou ADMIN |
| GET | `/notificacoes/minhas` | autenticado |
| GET | `/saude` | público |

Erros de domínio → HTTP: `ErroValidacao` 400 · `ErroNaoAutenticado` 401 · `ErroAcessoNegado` 403 · `ErroNaoEncontrado` 404 · `ErroConflito` 409 · `ErroRegraNegocio` 422 (tabela única em [src/shared/http/tratadorErros.ts](src/shared/http/tratadorErros.ts)).

---

## Ambiente de desenvolvimento: logs didáticos e painel visual

Em `npm run dev` o sistema já sobe **pronto para apresentar**:

- carrega os dados de demonstração (Maria, João, o comprador Restaurante Sabor da Terra e os três produtos) e o administrador;
- imprime um **banner** com os módulos, as portas síncronas e a topologia de eventos (quem publica, quem consome);
- registra **cada etapa** de cada requisição no terminal e no painel web em `/painel`.

### O que aparece em cada etapa

Toda requisição recebe um **ID de correlação** (8 caracteres, devolvido no cabeçalho `X-Correlacao-Id`). Esse ID passa automaticamente para as portas, para os eventos e para os consumidores, inclusive os que rodam em cascata. A indentação mostra a **cadeia causal**: cada evento gerado por outro evento fica um nível mais à direita.

```
15:10:17.649 3c5cc636 │ 🌐 HTTP         ▶ POST /pedidos  →  camada HTTP do módulo pedidos
15:10:17.652 3c5cc636 │ 🛒 PEDIDOS      🔌 PORTA SÍNCRONA pedidos ──► catalogo  CatalogoApi.consultarProduto("fa5989b6…")  [Porta síncrona]
15:10:17.652 3c5cc636 │ 📦 CATALOGO     ◄── retorno da porta: CatalogoApi.consultarProduto respondeu: Queijo Minas Frescal · R$ 38,50/KG · disponível 20
15:10:17.654 3c5cc636 │    📦 CATALOGO     • Fase 2: estoque RESERVADO para o pedido #f67d0c9f até 15:25 (15 min)  [Conascência temporal]
15:10:17.656 3c5cc636 │ 🛒 PEDIDOS      📣 publicou PedidoCriado v1 #c877e653  [Broker]
                      │       ↳ o broker vai entregar para: pagamentos, notificacoes (o publicador não sabe disso)
15:10:17.656 3c5cc636 │ 🌐 HTTP         ◀ 201 Created em 7,45 ms  · compras@sabordaterra.com (COMPRADOR)
15:10:17.657 3c5cc636 │    💳 PAGAMENTOS   📥 recebeu PedidoCriado #c877e653 (assíncrono, via broker)
15:10:17.658 3c5cc636 │    💳 PAGAMENTOS   • Gateway APROVOU a cobrança (transação fake-2196366c…)
15:10:17.659 3c5cc636 │    💳 PAGAMENTOS   📣 publicou PagamentoAprovado v1 #2338ee23  [Broker]
                      │          ↳ causado pelo evento #c877e653
15:10:17.660 3c5cc636 │       🛒 PEDIDOS      • Status do pedido #f67d0c9f: AGUARDANDO_PAGAMENTO → PAGO  [Conascência de execução]
   …
15:10:17.665 3c5cc636 │ 🏁 fluxo 3c5cc636 concluído (POST /pedidos) em 16 ms · 9 entregas a consumidores · 0 falhas
                      │       cadeia de eventos: PedidoCriado → PagamentoAprovado → PedidoPago → EntregaAgendada
```

| Símbolo | Significado |
|---|---|
| `▶` / `◀` | entrada e saída HTTP (com usuário, status e tempo; senhas e tokens aparecem redigidos) |
| `🔌` / `◄──` | chamada e retorno de uma **porta síncrona** (o Ce = 1 de Pedidos e de Catálogo) |
| `📣` | evento publicado: versão, ID, consumidores que vão recebê-lo, evento que o causou e payload |
| `📥` / `✔` / `✖` | entrega ao consumidor, conclusão (com tempo) e falha isolada |
| `•` | decisão de negócio narrada pelo módulo (reserva, cobrança, transição de status, frete…) |
| `[...]` | conceito de arquitetura que a etapa demonstra |
| `💡` | explicação didática (uma vez por fluxo, para não poluir) |
| `🏁` | fim da cascata assíncrona: a cadeia completa de eventos e o tempo total |

### Painel visual (`/painel`)

Abra **http://localhost:3000/painel** no navegador (pode projetar):

- **Topologia ao vivo**: cliente, os 8 módulos e o broker. Cada etapa vira uma animação: requisição HTTP (azul), porta síncrona (laranja), evento indo ao broker e do broker aos consumidores (amarelo).
- **Narração**: a etapa atual em uma frase, com o conceito e o "porquê".
- **Linha do tempo por fluxo**: um cartão por ID de correlação, com a cadeia de eventos. Clique em qualquer linha para ver o envelope completo do evento (id, versão, `correlacaoId`, `causadoPor`, payload).
- **Estoque** (físico, reservado, disponível) e **pedidos** (máquina de estados), atualizados a cada etapa.
- **Botões de cenário**: disparam requisições HTTP reais (pedido aprovado, pagamento recusado, estoque insuficiente, 401, 403, 400, consulta e relatório de ADMIN).
- **Velocidade** ("Bem devagar", "Apresentação", "Rápida", "Instantânea") e **Pausar**, para explicar passo a passo.

### Roteiro sugerido para a apresentação

1. Terminal 1: `npm run dev`. Mostre o banner: módulos, portas e quem publica ou consome cada evento.
2. Navegador: `http://localhost:3000/painel`, na velocidade "Apresentação".
3. Clique em **✅ Pedido aprovado**. Siga a narração: portas síncronas → reserva com prazo de 15 min → `PedidoCriado` → **201 antes do pagamento** → cascata até `EM_ENTREGA`.
4. Clique em **💳 Pagamento recusado** e mostre o estoque reservado voltando no quadro de estoque (compensação por evento).
5. Clique em **📦 Estoque insuficiente**, **🔒 401**, **🚫 403** e **🧩 400** para mostrar o mapeamento de erros de domínio para HTTP.
6. Alternativa só com terminal: `npm run cenarios` no terminal 2. Cada resposta mostra o ID de correlação, que você encontra no terminal 1.
7. Feche com `npm run arquitetura` (Ca/Ce/I e as regras R1–R5).

### Como isso foi feito sem acoplar os módulos

- **Decorator** ([EventBusRastreado](src/shared/observabilidade/EventBusRastreado.ts)): o Composition Root entrega a cada módulo uma "visão" do barramento com o nome dele. O EventBus real e os módulos não mudam.
- **Proxy** ([rastrearPorta](src/shared/observabilidade/rastrearPorta.ts)): envolve as portas `CatalogoApi` e `ProdutoresApi` e registra chamada, retorno e tempo.
- **Middleware HTTP** ([rastreamentoHttp](src/shared/http/rastreamentoHttp.ts)): abre o fluxo e gera o ID de correlação.
- **AsyncLocalStorage** ([contexto.ts](src/shared/observabilidade/contexto.ts)): propaga o ID por `await` e `setImmediate`. O envelope do evento ganhou `correlacaoId` e `causadoPor`, opcionais e fora do contrato de negócio, para funcionar também entre processos (RabbitMQ).
- **Diario**: os módulos só recebem uma interface mínima `Diario` para narrar decisões. Ela é muda por padrão, e os testes de domínio não mudam.

| Variável | Padrão (dev) | Efeito |
|---|---|---|
| `LOG_PAYLOADS` | `true` | `false` esconde payloads e corpos no terminal |
| `LOG_EXPLICACOES` | `completo` | `nenhum` esconde as linhas 💡 |
| `PAINEL` | ligado (fora de produção) | `false` não monta `/painel` |
| `SEMEAR_DADOS` | ligado (fora de produção) | `false` sobe sem dados de demonstração |
| `NO_COLOR` / `FORCE_COLOR` | auto | desliga ou força as cores ANSI |

---

## Árvore de pastas

```
marketplace-produtores-rurais/
├── src/
│   ├── app.ts                    ← Composition Root (injeção de dependências)
│   ├── server.ts                 ← API REST (Express) + EventBus + observabilidade + banner
│   ├── demo.ts                   ← demonstração ponta a ponta (com logs rastreados)
│   ├── semente.ts                ← dados de demonstração carregados no npm run dev
│   ├── painel/rotasPainel.ts     ← painel web (SSE) — ferramenta de dev, não é módulo de negócio
│   ├── shared/                   ← Shared Kernel mínimo (NUNCA importa módulos)
│   │   ├── events/
│   │   │   ├── EventBus.ts           interface + envelope (id, nome, versao, ocorridoEm, payload)
│   │   │   ├── EventBusEmMemoria.ts  EventEmitter + setImmediate + isolamento de falhas
│   │   │   ├── EventBusRabbitMQ.ts   exchange topic + fila por consumidor
│   │   │   ├── eventos.ts            catálogo de nomes (objeto Eventos as const)
│   │   │   └── contratos.ts          schemas Zod de cada evento
│   │   ├── observabilidade/      Rastreador, contexto (AsyncLocalStorage), EventBusRastreado (decorator),
│   │   │                         rastrearPorta (proxy), ImpressoraConsole, explicações didáticas
│   │   ├── http/                 segurança (JWT/perfil), tratador de erros, rastreamento HTTP, utilitários
│   │   ├── erros.ts              erros de domínio
│   │   ├── relogio.ts            Relogio, RelogioSistema, RelogioFixo
│   │   └── perfil.ts             enum Perfil
│   └── modules/
│       ├── autenticacao/   produtores/   catalogo/     pedidos/
│       └── pagamentos/     logistica/    notificacoes/ relatorios/
│           ├── domain/         regras de negócio puras (sem framework)
│           ├── application/    serviços / casos de uso / consumidores de eventos / portas
│           ├── infra/          repositórios (interface + memória) e adaptadores
│           ├── http/           rotas e controllers (HTTP ↔ DTO)
│           ├── index.ts        ÚNICA API pública do módulo
│           └── manifesto.ts    responsabilidade, dependeDe, publica, escuta
├── public/painel.html            ← página do painel (topologia animada, linha do tempo, estoque)
├── scripts/
│   ├── simular-cenarios.ts           ← npm run cenarios (cliente HTTP dos 7 cenários)
│   ├── verificar-arquitetura.ts      ← npm run arquitetura
│   └── arquitetura/verificador.ts    ← regras R1–R5 e métricas Ca/Ce/I
├── tests/                        ← Vitest (+ fixture de arquitetura violada)
├── docs/
│   ├── DOCUMENTO_ARQUITETURAL.pdf ← documento acadêmico final (PDF)
│   ├── ARQUITETURA.md             ← documento acadêmico (Markdown)
│   └── diagramas/*.png            ← diagramas C4 e de fluxo
├── docker/postgres/init.sql      ← um schema por módulo
└── docker-compose.yml            ← RabbitMQ + PostgreSQL (opcional)
```

---

## Diagramas (C4)

Linha contínua = chamada síncrona por porta/contrato · **linha tracejada = evento assíncrono**.

### Nível 1: Contexto

```mermaid
flowchart TB
    produtor["👨‍🌾 Produtor Rural<br/>[Pessoa]<br/>anuncia produtos e acompanha repasses"]
    comprador["🛒 Comprador<br/>[Pessoa]<br/>consumidor, restaurante ou mercado"]
    admin["🛡️ Administrador<br/>[Pessoa]<br/>modera e acompanha indicadores"]
    sistema["Marketplace de Produtores Rurais<br/>[Sistema de Software]<br/>conecta produtores a compradores;<br/>pedidos, pagamentos e entregas"]
    gateway["Gateway de Pagamento<br/>[Sistema Externo]<br/>PIX / Cartão / Boleto"]
    mensagens["Provedores de Mensagens<br/>[Sistema Externo]<br/>E-mail / SMS / WhatsApp"]
    mapas["Serviço de Mapas/Frete<br/>[Sistema Externo]"]

    produtor -- "cadastra produtos (HTTPS)" --> sistema
    comprador -- "busca e compra (HTTPS)" --> sistema
    admin -- "consulta relatórios (HTTPS)" --> sistema
    sistema -- "cobra pedidos (REST)" --> gateway
    sistema -. "envia notificações" .-> mensagens
    sistema -- "calcula rotas/frete" --> mapas

    classDef pessoa fill:#08427b,color:#fff,stroke:#052e56
    classDef sis fill:#1168bd,color:#fff,stroke:#0b4884
    classDef ext fill:#999,color:#fff,stroke:#6b6b6b
    class produtor,comprador,admin pessoa
    class sistema sis
    class gateway,mensagens,mapas ext
```

### Nível 2: Containers (arquitetura-alvo de produção)

```mermaid
flowchart TB
    usuarios["Produtores, Compradores e Administradores"]
    subgraph mk["Marketplace de Produtores Rurais"]
        web["Aplicação Web / PWA<br/>[SPA]"]
        lb["Load Balancer / API Gateway<br/>TLS, rate limit, roteamento"]
        api["API — Monólito Modular<br/>[Node.js + Express]<br/>N instâncias stateless"]
        broker[("Broker de Mensagens<br/>[RabbitMQ]<br/>filas por consumidor")]
        workers["Workers de Eventos<br/>[Node.js]<br/>escalam pela fila"]
        cache[("Cache<br/>[Redis]<br/>catálogo e sessões")]
        db[("Banco de Dados<br/>[PostgreSQL]<br/>um schema por módulo")]
    end
    gateway["Gateway de Pagamento"]
    msg["Provedores de Mensagens"]
    mapas["Serviço de Mapas/Frete"]

    usuarios -- HTTPS --> web
    web -- "JSON/HTTPS" --> lb
    lb -- REST --> api
    api -. "publica eventos" .-> broker
    broker -. "entrega eventos" .-> workers
    api -- "leitura do catálogo" --> cache
    api -- SQL --> db
    workers -- SQL --> db
    workers -- REST --> gateway
    workers -- API --> msg
    workers -- API --> mapas
```

### Nível 3: Componentes (módulos) e mapa de dependências

```mermaid
flowchart LR
    http["Camada HTTP<br/>(rotas REST + middlewares)"]
    bus[("EventBus<br/>(interface)<br/>memória | RabbitMQ")]
    aut[Autenticação]
    prod[Produtores]
    cat[Catálogo]
    ped[Pedidos]
    pag[Pagamentos]
    log[Logística]
    notif[Notificações]
    rel[Relatórios]

    http -- validarToken --> aut
    http --> prod & cat & ped & pag & log & notif & rel
    ped == "consultarProduto · reservarItens<br/>(porta CatalogoApi)" ==> cat
    cat == "buscarPorUsuario<br/>(porta ProdutoresApi)" ==> prod

    prod -. ProdutorCadastrado .-> bus
    ped -. "PedidoCriado · PedidoPago · PedidoCancelado" .-> bus
    pag -. "PagamentoAprovado · PagamentoRecusado" .-> bus
    log -. EntregaAgendada .-> bus

    bus -. PedidoCriado .-> pag
    bus -. "Pagamento* · EntregaAgendada" .-> ped
    bus -. "PedidoPago · PedidoCancelado" .-> cat
    bus -. PedidoPago .-> log
    bus -. PedidoPago .-> rel
    bus -. "5 eventos" .-> notif
```

### Fluxo do pedido orientado a eventos

```mermaid
sequenceDiagram
    autonumber
    actor C as Comprador
    participant P as Pedidos
    participant CA as Catálogo
    participant B as EventBus
    participant PG as Pagamentos
    participant L as Logística
    participant R as Relatórios
    participant N as Notificações
    C->>P: POST /pedidos (CriarPedidoRequest)
    P->>CA: consultarProduto + reservarItens (síncrono, expira em 15 min)
    P-->>B: PedidoCriado
    P->>C: 201 (AGUARDANDO_PAGAMENTO)
    B-->>PG: PedidoCriado
    alt pagamento aprovado
        PG-->>B: PagamentoAprovado
        B-->>P: PagamentoAprovado → status PAGO
        P-->>B: PedidoPago
        par em paralelo
            B-->>CA: baixa o estoque
            B-->>L: agenda a entrega
            B-->>R: atualiza a projeção
            B-->>N: avisa o comprador
        end
        L-->>B: EntregaAgendada
        B-->>P: status EM_ENTREGA
    else pagamento recusado
        PG-->>B: PagamentoRecusado
        B-->>P: status CANCELADO
        P-->>B: PedidoCancelado
        B-->>CA: libera a reserva
        B-->>N: avisa o comprador
    end
```

As versões em imagem dos diagramas estão em [docs/diagramas/](docs/diagramas/).

---

## Onde encontrar cada conceito no código

| Conceito | Arquivo |
|---|---|
| Composition Root / injeção de dependências | [src/app.ts](src/app.ts) |
| API pública por módulo | `src/modules/*/index.ts` |
| Dependências e eventos declarados | `src/modules/*/manifesto.ts` |
| Alta coesão (agregado Pedido) | [pedidos/domain/Pedido.ts](src/modules/pedidos/domain/Pedido.ts) |
| Alta coesão (agregado Produto, LCOM baixo) | [catalogo/domain/Produto.ts](src/modules/catalogo/domain/Produto.ts) |
| EventBus (porta assíncrona) | [shared/events/EventBus.ts](src/shared/events/EventBus.ts) |
| EventBus em memória (assíncrono, isolamento de falhas) | [shared/events/EventBusEmMemoria.ts](src/shared/events/EventBusEmMemoria.ts) |
| EventBus RabbitMQ (fase 2) | [shared/events/EventBusRabbitMQ.ts](src/shared/events/EventBusRabbitMQ.ts) |
| Porta síncrona Pedidos → Catálogo | [pedidos/application/portas.ts](src/modules/pedidos/application/portas.ts) |
| Porta síncrona Catálogo → Produtores | [catalogo/application/portas.ts](src/modules/catalogo/application/portas.ts) |
| Interfaces de serviços externos | `GatewayPagamento`, `CanalNotificacao`, `CalculadoraFrete` (Strategy) |
| Banco/repositório por módulo | `src/modules/*/infra/*Repositorio.ts` + [docker/postgres/init.sql](docker/postgres/init.sql) |
| **Conascência de Posição → Nome** (reduzida) | [pedidos/domain/CriarPedidoRequest.ts](src/modules/pedidos/domain/CriarPedidoRequest.ts) |
| **Conascência de Nome** (mantida, centralizada) | [shared/events/eventos.ts](src/shared/events/eventos.ts) |
| **Conascência de Tipo** (mantida e explicitada) | [shared/events/contratos.ts](src/shared/events/contratos.ts) |
| **Conascência de Significado → Nome** (eliminada) | [pedidos/domain/StatusPedido.ts](src/modules/pedidos/domain/StatusPedido.ts), [shared/perfil.ts](src/shared/perfil.ts) |
| **Conascência de Algoritmo** (localizada) | [autenticacao/application/TokenService.ts](src/modules/autenticacao/application/TokenService.ts) |
| **Conascência de Execução** (reduzida) | `TRANSICOES_PERMITIDAS` em [StatusPedido.ts](src/modules/pedidos/domain/StatusPedido.ts) |
| **Conascência Temporal** (controlada) | [catalogo/domain/Produto.ts](src/modules/catalogo/domain/Produto.ts) + [shared/relogio.ts](src/shared/relogio.ts) |
| Idempotência dos consumidores | `PagamentoService`, `LogisticaService`, `RelatoriosService`, `PedidoService.ao*` |
| Modelo de leitura (CQRS) | [relatorios/domain/ProjecaoVendas.ts](src/modules/relatorios/domain/ProjecaoVendas.ts) |
| Função de aptidão (R1–R5 e Ca/Ce/I) | [scripts/arquitetura/verificador.ts](scripts/arquitetura/verificador.ts) |
| Observabilidade por Decorator (EventBus) e Proxy (portas) | [EventBusRastreado.ts](src/shared/observabilidade/EventBusRastreado.ts), [rastrearPorta.ts](src/shared/observabilidade/rastrearPorta.ts) |
| Correlação e causalidade (`correlacaoId`, `causadoPor`) | [contexto.ts](src/shared/observabilidade/contexto.ts), [EventBus.ts](src/shared/events/EventBus.ts) |
| Painel visual em tempo real | [painel/rotasPainel.ts](src/painel/rotasPainel.ts) + [public/painel.html](public/painel.html) |
| Testes de cada conceito | [tests/](tests/) |

---

## Testes

| Arquivo | O que prova |
|---|---|
| [tests/fluxo-pedido.test.ts](tests/fluxo-pedido.test.ts) | fluxo feliz completo; pagamento recusado devolve o estoque; estoque insuficiente (tudo-ou-nada); idempotência |
| [tests/conascencia.test.ts](tests/conascencia.test.ts) | DTO inválido; evento fora do contrato rejeitado; entrega assíncrona e isolamento de falhas; transições inválidas; reserva expira após 15 min (RelogioFixo); token adulterado rejeitado |
| [tests/api-http.test.ts](tests/api-http.test.ts) | fluxo pela API REST; mapeamento 400/401/403/404/409/422; token adulterado → 401 |
| [tests/arquitetura.test.ts](tests/arquitetura.test.ts) | o projeto tem **zero violações**; o verificador detecta R1–R5 em um projeto propositalmente quebrado |
| [tests/rastreamento.test.ts](tests/rastreamento.test.ts) | um único ID de correlação liga a requisição à cascata; `causadoPor` encadeia os eventos; 201 registrado antes da 1ª entrega; senhas nunca vão para o log; erros HTTP explicados; falhas e contratos inválidos visíveis; impressora de terminal |

---

## Referência

RICHARDS, Mark; FORD, Neal. *Fundamentos da Arquitetura de Software: uma abordagem de engenharia*. Rio de Janeiro: Alta Books, 2024.
