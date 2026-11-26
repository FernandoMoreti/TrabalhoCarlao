# Documento Arquitetural: Marketplace para Pequenos Produtores Rurais

**Ênfase em escalabilidade · coesão, acoplamento e conascência**

- **Instituição:** Uni-FACEF – Centro Universitário Municipal de Franca · Departamento de Computação
- **Disciplina:** Arquitetura de Software · **Turma:** 6º semestre · **Docente:** Prof. Carlos Alberto Lucas
- **Equipe (trio):**
  - Fernando Moreti Bolela e Silva – RA 25644
  - Kaique Campos de Oliveira – RA 25452
  - Vinícius Panonko Ribeiro – RA 25796
- **Repositório:** https://github.com/FernandoMoreti/TrabalhoCarlao
- **Documento em PDF:** [docs/DOCUMENTO_ARQUITETURAL.pdf](DOCUMENTO_ARQUITETURAL.pdf)
- **Base teórica:** RICHARDS, Mark; FORD, Neal. *Fundamentos da Arquitetura de Software: uma abordagem de engenharia*. Rio de Janeiro: Alta Books, 2024.

> Este documento acompanha o protótipo executável. Cada decisão descrita aqui pode ser verificada no código; a tabela [Onde encontrar cada conceito no código](../README.md#onde-encontrar-cada-conceito-no-código) indica o arquivo exato.

---

## Sumário

1. [Descrição do problema](#1-descrição-do-problema)
2. [Características arquiteturais priorizadas](#2-características-arquiteturais-priorizadas)
3. [Estilo arquitetural escolhido e alternativas descartadas](#3-estilo-arquitetural-escolhido-e-alternativas-descartadas)
4. [Diagramas (C4)](#4-diagramas-c4)
5. [Identificação dos módulos](#5-identificação-dos-módulos)
6. [Análise de coesão](#6-análise-de-coesão)
7. [Análise de acoplamento](#7-análise-de-acoplamento)
8. [Análise de conascência](#8-análise-de-conascência)
9. [Justificativas e trade-offs](#9-justificativas-e-trade-offs)
10. [Evolução e escalabilidade](#10-evolução-e-escalabilidade)
11. [Referências](#11-referências)

---

## 1. Descrição do problema

### 1.1 Contexto

Pequenos produtores rurais, principalmente da agricultura familiar, têm dificuldade de chegar diretamente ao consumidor. A venda costuma **depender de atravessadores**, que ficam com boa parte da margem e definem o preço pago ao produtor. Ao mesmo tempo, consumidores finais, restaurantes e mercados locais procuram produtos frescos, de origem conhecida e a preço justo, mas não têm um canal simples para encontrar quem produz na região.

A proposta é um **marketplace** em que o produtor anuncia o que tem disponível (queijos, ovos, café, hortaliças, frutas etc.), o comprador monta um pedido que pode reunir itens de **vários produtores**, paga pela plataforma e recebe a entrega. A plataforma faz o **repasse** do valor a cada produtor, descontando uma taxa de serviço (5%).

### 1.2 Atores

| Ator | Objetivo no sistema |
|---|---|
| **Produtor rural** | Cadastrar-se, anunciar produtos com preço, unidade e estoque, acompanhar vendas e repasses. |
| **Comprador** | Pessoa física, restaurante ou mercado: buscar produtos, comprar, pagar e acompanhar a entrega. |
| **Administrador** | Moderar cadastros e acompanhar indicadores (vendas por produtor, produtos mais vendidos). |
| **Sistemas externos** | Gateway de pagamento (PIX/cartão/boleto), provedores de e-mail/SMS/WhatsApp e serviço de mapas/frete. |

### 1.3 Requisitos funcionais

- Cadastro e autenticação de usuários com perfis (Produtor, Comprador, Administrador).
- Cadastro de produtores e de produtos (preço, unidade de medida, estoque).
- Criação de pedidos com itens de vários produtores e **reserva de estoque** durante o pagamento.
- Pagamento por gateway externo e cálculo do repasse por produtor.
- Cálculo de frete e agendamento de entrega.
- Notificações ao usuário a cada etapa do pedido.
- Relatórios de vendas.

### 1.4 Requisitos de escalabilidade

| Situação | Impacto na carga | Exigência arquitetural |
|---|---|---|
| **Picos de safra e feiras** (colheita do café, festas juninas, feiras regionais, datas comemorativas) | Rajadas curtas de acesso à vitrine e de pedidos | Absorver rajadas sem derrubar a venda; aumentar e reduzir capacidade sob demanda |
| **Crescimento regional** (novas cidades e regiões entrando na plataforma) | Crescimento contínuo de produtores, produtos e compradores | Escalar horizontalmente sem reescrever o sistema |
| **Muitos pedidos simultâneos** | Concorrência pelo mesmo estoque; picos no gateway de pagamento | Reserva de estoque consistente; processamento pesado fora da requisição do usuário |

---

## 2. Características arquiteturais priorizadas

Seguindo Richards e Ford, a arquitetura parte das **características arquiteturais** (requisitos não funcionais) que o domínio exige, e não da tecnologia. Priorizamos **poucas** características, porque cada uma a mais aumenta a complexidade do projeto.

| Característica | Por que importa neste domínio | Como a arquitetura atende | Evidência no protótipo |
|---|---|---|---|
| **Escalabilidade** (principal) | Picos em safras, feiras e campanhas; crescimento por novas regiões | API **stateless** com N instâncias; processamento pesado em **consumidores assíncronos** escalados pela fila; leitura do catálogo com cache | Nenhum estado de sessão na API (JWT); `EventBusRabbitMQ` com fila por consumidor (*competing consumers*) |
| **Elasticidade** | Os picos são sazonais e curtos | Instâncias e workers entram e saem sob demanda; a **fila absorve rajadas** | Pagamentos/Logística/Notificações só reagem a eventos e podem rodar como workers separados |
| **Manutenibilidade** | Equipe pequena; o sistema precisa ser entendido e alterado com segurança | Módulos com **alta coesão** e **baixo acoplamento**; regras em `domain/` sem framework | 8 módulos com `index.ts` + `manifesto.ts`; função de aptidão |
| **Evolutibilidade** | Novos meios de pagamento, canais, regras de frete e, no futuro, microsserviços | **Portas/interfaces** para tudo que é externo; Composition Root concentra as ligações | `GatewayPagamento`, `CanalNotificacao`, `CalculadoraFrete`, `CatalogoApi` |
| **Disponibilidade** | Falha no envio de notificação ou no relatório **não pode impedir a venda** | Comunicação assíncrona **isola falhas**: cada consumidor falha sozinho | `EventBusEmMemoria` captura a exceção de cada consumidor (testado) |
| **Segurança** | Dados pessoais (CPF/CNPJ) e pagamentos | Token assinado, autorização por perfil, segredos fora do código, preço nunca vem do cliente | `TokenService` (HS256 fixo), `exigirPerfil`, documento mascarado, `JWT_SECRET` por variável de ambiente |

---

## 3. Estilo arquitetural escolhido e alternativas descartadas

### 3.1 Estilo escolhido: monólito modular orientado a eventos (topologia broker)

- **Monólito modular:** um único artefato implantável, dividido em módulos **por domínio** (e não por camada técnica). Cada módulo tem API pública (`index.ts`), dados próprios (repositório próprio) e camadas internas.
- **Orientado a eventos, topologia *broker*:** os módulos se comunicam principalmente por **eventos de domínio** publicados em um barramento (`EventBus`). Não há mediador central orquestrando o fluxo: cada módulo reage ao evento anterior (coreografia). No protótipo o barramento fica em memória; em produção, é o RabbitMQ.
- **Camadas dentro de cada módulo:** `http → application → domain ← infra`. A regra de negócio (`domain`) não depende de framework nem de banco.
- **Preparado para microsserviços:** como os módulos já não compartilham código nem dados, a extração futura é trocar um adaptador no Composition Root.

### 3.2 Alternativas consideradas

| Alternativa | Vantagens | Desvantagens | Decisão |
|---|---|---|---|
| **Arquitetura em camadas tradicional** (particionada por técnica) | Simples e conhecida | Cada mudança de domínio atravessa todas as camadas; baixa coesão por domínio; escala só como um bloco | **Descartada** como estilo principal (usada só *dentro* de cada módulo) |
| **Microsserviços desde o início** | Escala e deploy independentes | Custo operacional alto (rede, observabilidade, consistência distribuída, vários pipelines) para equipe pequena e produto em validação | **Adiada**: é a evolução planejada (fase 3) |
| **Event-driven com topologia *mediator*** | Fluxo centralizado, fácil de visualizar e de tratar erros | O mediador concentra conhecimento de todos os módulos (acoplamento alto e ponto único de mudança) | **Descartada**: a coreografia mantém os módulos desconhecidos entre si |
| **Microkernel (plugins)** | Bom para produtos com núcleo estável e extensões | O domínio não tem um "núcleo" com plugins; os módulos têm peso parecido | **Descartada** |
| **Monólito modular + eventos** | Fronteiras claras, deploy simples, baixo acoplamento, caminho direto para microsserviços | Escala menos granular; exige disciplina para não violar fronteiras | **Escolhida**, com função de aptidão para garantir as fronteiras |

> **Primeira Lei da Arquitetura de Software (Richards e Ford):** "Tudo em arquitetura de software é um trade-off." A escolha acima troca escala granular imediata por simplicidade operacional agora, sem fechar a porta para microsserviços depois.

---

## 4. Diagramas (C4)

A arquitetura é representada com o **C4 Model** (Contexto, Containers e Componentes), mais o fluxo de eventos e a estrutura interna de um módulo. Convenção: **linha contínua = chamada síncrona por porta/contrato**; **linha tracejada = evento assíncrono**. As versões em imagem estão em [docs/diagramas/](diagramas/).

### 4.1 Nível 1: Contexto

```mermaid
flowchart TB
    produtor["Produtor Rural<br/>[Pessoa]"]
    comprador["Comprador<br/>[Pessoa]"]
    admin["Administrador<br/>[Pessoa]"]
    sistema["Marketplace de Produtores Rurais<br/>[Sistema de Software]"]
    gateway["Gateway de Pagamento<br/>[Externo]"]
    mensagens["Provedores de Mensagens<br/>[Externo]"]
    mapas["Serviço de Mapas/Frete<br/>[Externo]"]
    produtor -- "cadastra produtos (HTTPS)" --> sistema
    comprador -- "busca e compra (HTTPS)" --> sistema
    admin -- "consulta relatórios (HTTPS)" --> sistema
    sistema -- "cobra pedidos (REST)" --> gateway
    sistema -. "envia notificações" .-> mensagens
    sistema -- "calcula rotas/frete" --> mapas
```

![C4 Contexto](diagramas/c4_contexto.png)

### 4.2 Nível 2: Containers (arquitetura-alvo de produção)

```mermaid
flowchart TB
    usuarios["Produtores, Compradores e Administradores"]
    subgraph mk["Marketplace de Produtores Rurais"]
        web["Aplicação Web / PWA [SPA]"]
        lb["Load Balancer / API Gateway"]
        api["API: Monólito Modular<br/>[Node.js + Express]<br/>N instâncias stateless"]
        broker[("RabbitMQ<br/>filas por consumidor")]
        workers["Workers de Eventos<br/>escalam pela fila"]
        cache[("Redis<br/>cache do catálogo")]
        db[("PostgreSQL<br/>um schema por módulo")]
    end
    usuarios -- HTTPS --> web -- "JSON/HTTPS" --> lb -- REST --> api
    api -. "publica eventos" .-> broker
    broker -. "entrega eventos" .-> workers
    api -- "leitura do catálogo" --> cache
    api -- SQL --> db
    workers -- SQL --> db
    workers -- REST --> gw["Gateway de Pagamento"]
    workers -- API --> msg["Provedores de Mensagens"]
    workers -- API --> mapas["Serviço de Mapas/Frete"]
```

![C4 Containers](diagramas/c4_containers.png)

### 4.3 Nível 3: Componentes (módulos) e mapa de dependências

```mermaid
flowchart LR
    http["Camada HTTP"]
    bus[("EventBus<br/>memória | RabbitMQ")]
    http -- validarToken --> aut[Autenticação]
    http --> prod[Produtores] & cat[Catálogo] & ped[Pedidos] & pag[Pagamentos] & log[Logística] & notif[Notificações] & rel[Relatórios]
    ped == "CatalogoApi" ==> cat
    cat == "ProdutoresApi" ==> prod
    prod -. ProdutorCadastrado .-> bus
    ped -. "PedidoCriado · PedidoPago · PedidoCancelado" .-> bus
    pag -. "PagamentoAprovado · PagamentoRecusado" .-> bus
    log -. EntregaAgendada .-> bus
    bus -. PedidoCriado .-> pag
    bus -. "Pagamento* · EntregaAgendada" .-> ped
    bus -. "PedidoPago · PedidoCancelado" .-> cat
    bus -. PedidoPago .-> log & rel
    bus -. "5 eventos" .-> notif
```

![C4 Componentes](diagramas/c4_componentes.png)

### 4.4 Fluxo do pedido e camadas internas de um módulo

![Fluxo do pedido](diagramas/fluxo_pedido.png)

![Camadas do módulo](diagramas/camadas_modulo.png)

---

## 5. Identificação dos módulos

O sistema foi particionado **por domínio** em oito módulos. Cada um tem responsabilidade única, dados próprios e expõe apenas `index.ts` (API pública) e `manifesto.ts` (dependências e eventos declarados).

| Módulo | Responsabilidade (o que FAZ) | O que NÃO faz | Publica / Escuta |
|---|---|---|---|
| **autenticacao** | Credenciais, hash de senha (bcrypt), perfis, emissão e validação de JWT | Não guarda dados do produtor nem do comprador | — |
| **produtores** | Cadastro do produtor: CPF/CNPJ, propriedade, município, UF | Não gerencia produtos nem login | Publica `ProdutorCadastrado` |
| **catalogo** | Produtos, preço, unidade, estoque e **reservas com expiração** (15 min) | Não cria pedidos nem cobra | Escuta `PedidoPago`, `PedidoCancelado` |
| **pedidos** | Ciclo de vida do pedido: itens, total, máquina de estados | Não cobra, não calcula frete, não envia mensagens | Publica `PedidoCriado`, `PedidoPago`, `PedidoCancelado` · Escuta `PagamentoAprovado/Recusado`, `EntregaAgendada` |
| **pagamentos** | Cobrança no gateway, idempotência, repasse por produtor (5%) | Não altera o status do pedido diretamente | Escuta `PedidoCriado` · Publica `PagamentoAprovado/Recusado` |
| **logistica** | Cálculo de frete (Strategy) e agendamento de entregas | Não conhece pagamentos nem estoque | Escuta `PedidoPago` · Publica `EntregaAgendada` |
| **notificacoes** | Modelos de mensagem e envio por canal | Não contém regra de negócio de nenhum outro domínio | Escuta 5 eventos |
| **relatorios** | Modelos de leitura (CQRS): vendas por produtor, produtos mais vendidos | Não lê dados de outros módulos; não escreve em outros módulos | Escuta `PedidoPago` |

Partes de infraestrutura, **sem regra de negócio**:

- **`src/shared`** (Shared Kernel mínimo): `EventBus` + implementações, catálogo e contratos de eventos, erros de domínio, `Relogio`, enum `Perfil` e utilitários HTTP. **Nunca importa módulos** (regra R2).
- **`src/app.ts`** (Composition Root): o único arquivo que conhece todos os módulos e faz a injeção de dependências.

---

## 6. Análise de coesão

Coesão mede o quanto os elementos de um módulo **pertencem juntos**. Richards e Ford apresentam a escala (da melhor para a pior): **funcional**, sequencial, comunicacional, procedural, temporal, lógica e coincidental. Buscamos a **coesão funcional**, em que todos os elementos contribuem para uma única responsabilidade. O critério prático foi: *"agrupar o que muda pelo mesmo motivo e separar o que muda por motivos diferentes"*.

### 6.1 Coesão de cada módulo

| Módulo | Tipo de coesão | Por que esses elementos estão juntos | O que foi separado (e por quê) |
|---|---|---|---|
| autenticacao | Funcional | `Usuario`, hash de senha e `TokenService` mudam pelo mesmo motivo: política de identidade/segurança | Dados da propriedade rural foram para **produtores** (juntos, a coesão seria só comunicacional: mesmo "usuário", motivos de mudança diferentes) |
| produtores | Funcional | Todas as regras tratam da identidade do produtor (documento, propriedade, localização) | Produtos ficaram no **catálogo**: mudanças de cadastro não afetam vendas |
| catalogo | Funcional | Produto, estoque e reserva formam um único agregado: não existe reserva sem produto nem venda sem checar estoque. A regra "disponível = estoque − reservas válidas" fica em um só lugar | **Não** foi criado um módulo "Estoque": separá-lo criaria conascência de execução distribuída (reservar em um, precificar em outro) sem ganho real |
| pedidos | Funcional | Agregado `Pedido`, `StatusPedido`, tabela de transições e `CriarPedidoRequest` tratam de uma coisa só: o ciclo de vida do pedido | Cobrança foi para **pagamentos**; frete para **logística**; mensagens para **notificações** |
| pagamentos | Funcional | Gateway, idempotência e repasse mudam por motivos **financeiros** (fornecedor, taxas, impostos) | Separado de pedidos: trocar de gateway não toca o código de pedidos (juntos, seria coesão lógica) |
| logistica | Funcional | Calculadora de frete e entrega mudam por motivos logísticos (transportadora, região, prazo) | Não conhece pagamento nem estoque |
| notificacoes | Funcional | Modelos de mensagem e canais mudam por motivos de comunicação (texto, novo canal) | Fora de pedidos: novo canal (WhatsApp) = nova `CanalNotificacao`, sem tocar pedidos |
| relatorios | Funcional (leitura) | Projeções otimizadas para consulta; mudam quando surge um novo indicador | Dados próprios: consultas analíticas não disputam recursos com a operação de vendas |

### 6.2 Evidências de alta coesão no código

- **Todas** as mudanças de status ficam no agregado `Pedido` (`marcarComoPago`, `cancelar`, `marcarEmEntrega`, `marcarComoEntregue`): nenhum outro módulo altera o status; eles publicam fatos aos quais o pedido reage.
- **Todas** as regras de estoque ficam em `Produto` (`reservar`, `confirmarReserva`, `liberarReserva`, `estoqueDisponivel`).
- Cada `manifesto.ts` tem **uma frase de responsabilidade**. Se a frase precisar de "e também…", é sinal de baixa coesão.

### 6.3 LCOM (Lack of Cohesion in Methods)

A métrica LCOM, citada no livro, conta quantos pares de métodos de uma classe **não** compartilham atributos. Nas classes de domínio do protótipo:

- Em `Produto`, os métodos `estoqueDisponivel`, `quantidadeReservada`, `verificarDisponibilidade`, `reservar`, `confirmarReserva`, `liberarReserva` e `removerReservasExpiradas` operam todos sobre `_estoque` e/ou `reservas` → **LCOM baixo** (alta coesão).
- Em `Pedido`, todos os métodos de transição usam `_status` e `_historico` via `transicionar()` → **LCOM baixo**.
- Um sinal de alerta seria uma classe `PedidoService` que também calculasse frete e repasse: os métodos de frete não tocariam os atributos de pagamento, elevando o LCOM. Foi exatamente essa a separação feita.

---

## 7. Análise de acoplamento

Acoplamento mede o quanto um componente depende de outros. Richards e Ford distinguem o **acoplamento aferente (Ca)**, dependências que **chegam**, do **eferente (Ce)**, dependências que **saem**, e definem a **instabilidade** `I = Ce / (Ca + Ce)`. Também separam o acoplamento **estático** (como os componentes estão ligados no código) do **dinâmico** (como se comunicam em execução: síncrono ou assíncrono).

### 7.1 Mapa de dependências entre módulos

| Origem | Destino | Tipo | Mecanismo | Justificativa |
|---|---|---|---|---|
| Pedidos | Catálogo | **Síncrono** | Porta `CatalogoApi` (`consultarProduto`, `reservarItens`) | O comprador precisa saber, na hora, se o pedido foi aceito com o preço atual e o estoque reservado |
| Catálogo | Produtores | **Síncrono** | Porta `ProdutoresApi` (`buscarPorUsuario`) | Só produtor cadastrado pode anunciar; verificação imediata |
| Camada HTTP | Autenticação | **Síncrono** | Função `validarToken` injetada | Toda requisição protegida é validada antes de prosseguir |
| Pedidos | Pagamentos | Assíncrono | `PedidoCriado` | Cobrança pode demorar; o pedido não deve esperar |
| Pagamentos | Pedidos | Assíncrono | `PagamentoAprovado` / `PagamentoRecusado` | Pagamentos não conhece Pedidos: só informa o resultado |
| Pedidos | Catálogo, Logística, Relatórios, Notificações | Assíncrono | `PedidoPago` | Um evento, vários interessados; Pedidos não sabe quem são |
| Pedidos | Catálogo, Notificações | Assíncrono | `PedidoCancelado` | Libera estoque e avisa o comprador |
| Logística | Pedidos, Notificações | Assíncrono | `EntregaAgendada` | Status `EM_ENTREGA` e aviso ao comprador |
| Produtores | Notificações | Assíncrono | `ProdutorCadastrado` | Mensagem de boas-vindas |

Existem só **duas** dependências síncronas entre módulos de negócio (Pedidos→Catálogo e Catálogo→Produtores), e ambas passam por **interfaces injetadas**, nunca por `import` direto. O grafo de dependências síncronas é **acíclico** (verificado pela regra R5).

### 7.2 Comunicação síncrona × assíncrona

| | Síncrona (porta) | Assíncrona (evento) |
|---|---|---|
| Quando usar | A resposta é necessária **agora** para o usuário | O resultado pode chegar **depois** (consistência eventual) |
| Acoplamento dinâmico | Temporal: se o destino cair, a origem falha | Nenhum: o broker guarda a mensagem; falhas ficam isoladas |
| Quem conhece quem | A origem conhece a **interface** do destino | O publicador **não conhece** os consumidores |
| No protótipo | Chamada em memória via adaptador no `app.ts` | `EventBusEmMemoria` com `setImmediate` |
| Em produção | Cliente REST + *circuit breaker* atrás da mesma interface | `EventBusRabbitMQ`: exchange *topic* + fila por consumidor |

### 7.3 Estratégias utilizadas para reduzir o acoplamento

| Estratégia | Onde | Como reduz o impacto de mudanças |
|---|---|---|
| **Eventos assíncronos / broker** | Pedidos, Pagamentos, Logística, Notificações, Relatórios | Publicador não conhece consumidores. Um novo módulo (ex.: Fidelidade) só assina um evento, sem alterar Pedidos. Falhas ficam isoladas |
| **Interfaces / contratos** | `CatalogoApi`, `ProdutoresApi`, `GatewayPagamento`, `CanalNotificacao`, `CalculadoraFrete`, repositórios, `EventBus` | Dependência de abstração (DIP). Trocar de gateway, de canal ou de banco exige só um novo adaptador |
| **Interface definida pelo consumidor** | `pedidos/application/portas.ts`, `catalogo/application/portas.ts` | Cada módulo declara apenas o que precisa (ISP); o provedor não impõe sua API inteira |
| **Injeção de dependências** | `src/app.ts` (Composition Root) | As ligações ficam em um único arquivo; testes injetam `RelogioFixo`, gateway fake, canal silencioso |
| **Banco/schema por módulo** | Repositório próprio em cada `infra/`; `docker/postgres/init.sql` | Elimina o acoplamento por banco compartilhado: mudar a tabela de Pagamentos não quebra Relatórios |
| **API pública única por módulo** | `modules/*/index.ts` | Detalhes internos podem ser reescritos livremente; o que é externo é pequeno e explícito |
| **Contratos de evento validados** | `shared/events/contratos.ts` | Erros de integração aparecem na origem, não no consumidor |
| **Função de aptidão** | `npm run arquitetura` | Impede automaticamente imports entre módulos, ciclos e eventos órfãos (evita a erosão da arquitetura) |
| **Observabilidade transversal** | `shared/observabilidade/` montado em `src/app.ts` | Decorator do EventBus e Proxy das portas registram cada etapa **sem** que os módulos importem o rastreador; eles recebem só a interface `Diario` |

### 7.4 Métricas Ca / Ce / I (calculadas pela função de aptidão)

Saída de `npm run arquitetura` (Ca e Ce contam dependências **síncronas** declaradas em `dependeDe`; eventos não criam acoplamento estático entre módulos):

| Módulo | Ca | Ce | I = Ce/(Ca+Ce) | Publica | Escuta | Leitura |
|---|---|---|---|---|---|---|
| autenticacao | 0* | 0 | 0,00 | — | — | Estável. *Usada pela camada HTTP, não por módulos |
| produtores | 1 | 0 | 0,00 | 1 | 0 | **Estável**: outros dependem dele; deve mudar pouco |
| catalogo | 1 | 1 | 0,50 | 0 | 2 | Intermediário |
| pedidos | 0 | 1 | **1,00** | 3 | 3 | **Instável**: depende de outro, mas ninguém depende dele de forma síncrona; pode mudar com segurança |
| pagamentos | 0 | 0 | 0,00 | 2 | 1 | Isolado: só eventos |
| logistica | 0 | 0 | 0,00 | 1 | 1 | Isolado: só eventos |
| notificacoes | 0 | 0 | 0,00 | 0 | 5 | Consumidor puro |
| relatorios | 0 | 0 | 0,00 | 0 | 1 | Consumidor puro |

Os valores seguem o **Princípio das Dependências Estáveis**: as dependências apontam para módulos mais estáveis, **Pedidos (I = 1) → Catálogo (I = 0,5) → Produtores (I = 0)**. O teste `tests/arquitetura.test.ts` garante esses números.

### 7.5 Impacto de mudanças futuras

| Mudança futura | Módulos alterados | Módulos NÃO afetados |
|---|---|---|
| Trocar o gateway de pagamento | Pagamentos (novo adaptador) + Composition Root | Todos os outros |
| Notificações por WhatsApp | Notificações (novo `CanalNotificacao`) | Todos os outros |
| Nova regra de frete por região | Logística (nova `CalculadoraFrete`) | Todos os outros |
| Novo relatório (ticket médio por região) | Relatórios | Todos os outros |
| Programa de fidelidade | Novo módulo que escuta `PedidoPago` | **Nenhum** módulo existente |
| Extrair Pagamentos como microsserviço | Pagamentos + infraestrutura (RabbitMQ) | Pedidos não muda: já se comunica por eventos |

---

## 8. Análise de conascência

**Conascência** (Meilir Page-Jones, adotada por Richards e Ford) é uma forma mais precisa de analisar acoplamento: dois componentes são conascentes quando **uma mudança em um exige mudança no outro** para manter o sistema correto.

- **Estática** (visível no código), da mais fraca para a mais forte: **Nome → Tipo → Significado/Convenção → Posição → Algoritmo**.
- **Dinâmica** (só aparece em execução), da mais fraca para a mais forte: **Execução (ordem) → Temporal → Valores → Identidade**.

### 8.1 Propriedades e regras

Três propriedades orientam a análise:

- **Força:** quão difícil é refatorar aquele tipo de conascência (nome é fácil; algoritmo e identidade são difíceis).
- **Localidade:** os elementos estão **perto** (mesma classe/módulo) ou **longe** (entre módulos)? Conascência forte é tolerável quando é local.
- **Grau:** quantos elementos são afetados (2 classes ou 50).

Regras seguidas (Page-Jones / Richards e Ford):

1. Minimizar a conascência total dividindo o sistema em elementos encapsulados (os **módulos**).
2. Minimizar a conascência que **atravessa** as fronteiras de encapsulamento.
3. Maximizar a conascência **dentro** das fronteiras (é aceitável conascência forte dentro de uma classe ou módulo).
4. **Converter formas fortes em formas fracas** (ex.: Posição → Nome; Significado → Nome).

### 8.2 Casos identificados

| # | Tipo | Onde | Decisão | Justificativa | Impacto na manutenção |
|---|---|---|---|---|---|
| 1 | **Posição** (estática, forte) | Criação de pedido: `criarPedido(id, qtd, preco, metodo)` | **Reduzida** → Nome (DTO `CriarPedidoRequest`) | Trocar `quantidade` e `preco` de lugar não dá erro de compilação (ambos `number`) e gera bug silencioso | A ordem deixa de importar; campos opcionais novos não quebram quem chama; validação Zod em um lugar; **preço passou a vir do Catálogo**, fechando uma brecha de segurança |
| 2 | **Nome** (estática, a mais fraca) | Nomes dos eventos entre publicador e consumidores | **Mantida**, centralizada no objeto `Eventos` (`as const`) | É inevitável em qualquer integração; é a forma mais fraca | Grau alto (até 5 consumidores), força mínima. Erro de digitação vira erro de compilação; renomear é refatoração automática |
| 3 | **Tipo** (estática) | Campos dos eventos (ex.: `valorTotal: number`) | **Mantida e explicitada**: schemas Zod validados **na publicação** | Inerente ao contrato; o risco é o erro aparecer longe da origem | Evento inválido é rejeitado no publicador e nos testes, não em produção no consumidor. O campo `versao` permite evoluir o contrato |
| 4 | **Significado/Convenção** (estática) | Status do pedido e perfil do usuário | **Eliminada** → enums `StatusPedido` e `Perfil` (vira Nome) | Com números/strings mágicos (`status === 2`, `"admin"`), todo módulo teria de conhecer a convenção | O compilador aponta valores inválidos; o enum documenta todos os estados |
| 5 | **Algoritmo** (estática, forte) | Assinatura e validação do JWT (HMAC-SHA256 + segredo) | **Mantida e localizada** na classe `TokenService` | Necessária; aceitável porque a localidade é máxima (mesma classe) | Trocar para RS256 altera **um** arquivo; a camada HTTP recebe só `validarToken` |
| 6 | **Execução** (dinâmica) | Ordem dos status do pedido | **Reduzida**: tabela `TRANSICOES_PERMITIDAS` + fluxo dirigido por eventos | Se vários módulos tivessem de chamar métodos na ordem certa, haveria conascência de execução **entre módulos** (forte e distante) | A ordem que sobrou é local (dentro de Pedidos); consumidores idempotentes tornam reentregas seguras |
| 7 | **Temporal** (dinâmica) | Reserva de estoque durante o pagamento (15 min) | **Mantida e controlada**: `expiraEm` + `estoqueDisponivel(agora)` + `Relogio` injetado | É inerente ao negócio: Catálogo e Pagamentos dependem do tempo | Estoque volta sozinho (sem job); prazo configurável em um ponto; comportamento testável (teste avança 16 min com `RelogioFixo`) |

### 8.3 Detalhamento com código

**Caso 1: Posição → Nome** ([CriarPedidoRequest.ts](../src/modules/pedidos/domain/CriarPedidoRequest.ts))

```ts
// ANTES: conascência de posição (forte)
criarPedido(compradorId, produtoId, quantidade, preco, metodo);

// DEPOIS: conascência de nome (fraca)
criarPedido(new CriarPedidoRequest({
  compradorId, metodoPagamento: MetodoPagamento.PIX,
  itens: [{ produtoId, quantidade }],
}));
```

**Caso 3: Tipo explicitado** ([contratos.ts](../src/shared/events/contratos.ts))

```ts
[Eventos.PagamentoAprovado]: z.object({
  pedidoId: id, pagamentoId: id,
  valor: dinheiro.positive(), aprovadoEm: z.string().datetime(),
}),
// EventBus.publicar() → criarEnvelope() → validarPayload() lança ErroContratoEvento
```

**Caso 4: Significado → Nome** ([StatusPedido.ts](../src/modules/pedidos/domain/StatusPedido.ts), [perfil.ts](../src/shared/perfil.ts))

```ts
// ANTES: if (pedido.status === 2) { ... }   // o que é 2?
if (pedido.status === StatusPedido.PAGO) { ... }
if (usuario.perfil === Perfil.ADMIN) { ... }
```

**Caso 6: Execução reduzida**

```ts
export const TRANSICOES_PERMITIDAS = {
  AGUARDANDO_PAGAMENTO: [PAGO, CANCELADO],
  PAGO:                 [EM_ENTREGA, CANCELADO],
  EM_ENTREGA:           [ENTREGUE],
  ENTREGUE: [], CANCELADO: [],
};
```

**Caso 7: Temporal controlada** ([Produto.ts](../src/modules/catalogo/domain/Produto.ts))

```ts
estoqueDisponivel(agora: Date): number {
  // reservas com expiraEm <= agora são simplesmente ignoradas
}
// O "agora" vem do Relogio injetado; nos testes, RelogioFixo.avancarMinutos(16)
```

Risco remanescente aceito: um pagamento aprovado **depois** da expiração da reserva só é honrado se ainda houver estoque livre; caso contrário, `confirmarReserva` sinaliza `ErroReservaExpirada` e a compensação (estorno) fica como evolução futura.

---

## 9. Justificativas e trade-offs

> "Tudo em arquitetura é um trade-off." (Richards e Ford)

### 9.1 Por que camadas (só dentro dos módulos)?

As camadas `http → application → domain ← infra` isolam a regra de negócio de detalhes técnicos. O domínio não conhece Express, banco nem RabbitMQ: pode ser testado sem infraestrutura, e a tecnologia pode ser trocada sem reescrever regras. Não usamos camadas como estilo **principal** porque a partição técnica espalharia cada mudança de domínio pelo sistema inteiro.

### 9.2 Trade-offs considerados

| Decisão | O que ganhamos | O que pagamos | Mitigação |
|---|---|---|---|
| **Consistência eventual** (eventos assíncronos) | Baixo acoplamento, isolamento de falhas, escala pela fila | O pedido fica alguns instantes em `AGUARDANDO_PAGAMENTO`; o estado do sistema não é atômico entre módulos | Status visível ao usuário; reserva de estoque garante que não se vende o que não existe; consumidores idempotentes |
| **Monólito modular × microsserviços** | Deploy e operação simples; transações locais; refatoração fácil entre módulos | Escala menos granular (escala o monólito inteiro); um bug grave pode derrubar todos os módulos | Workers separados para consumidores; fronteiras garantidas por função de aptidão; caminho de extração planejado |
| **Duplicação de dados por módulo** (sem banco compartilhado) | Independência de evolução e de escala de cada módulo | Dados copiados (nome do produto e preço no pedido, nos eventos e no relatório) | São **cópias imutáveis e históricas** do momento da venda (o preço do pedido *não deve* mudar se o produtor reajustar depois) |
| **Complexidade de depuração assíncrona** | Fluxo desacoplado e extensível | Rastrear um pedido exige seguir vários eventos em módulos diferentes; ordem de execução não é óbvia | Envelope com `id` do evento e `pedidoId` em todos os payloads (correlação); histórico de status no agregado; `aguardarProcessamento()` torna os testes determinísticos; falhas registradas pelo EventBus |
| **Chamada síncrona Pedidos → Catálogo** | Resposta imediata e consistente ao comprador | Acoplamento temporal: se o Catálogo cair, não há pedidos | Dependência por interface; cache de leitura; *circuit breaker* na fase 3 |
| **Reserva de estoque com expiração** | Não vende o que não existe; estoque volta sozinho | Conascência temporal; pagamento tardio precisa de compensação | Prazo configurável; relógio injetável; compensação planejada |
| **Validação de contratos na publicação** | Erros detectados na origem | Pequeno custo de processamento por evento | Schemas leves (Zod) |

### 9.3 Registro resumido de decisões (ADRs)

| ADR | Decisão | Status |
|---|---|---|
| 001 | Estilo: monólito modular orientado a eventos, particionado por domínio | Aceita |
| 002 | Módulos só se comunicam por eventos ou portas injetadas; nunca por import direto | Aceita (verificada por função de aptidão) |
| 003 | Um schema de banco por módulo; proibido acessar dados de outro módulo | Aceita |
| 004 | Contratos de eventos versionados e validados com Zod | Aceita |
| 005 | Consumidores de eventos idempotentes (entrega "pelo menos uma vez") | Aceita |
| 006 | Reserva de estoque expira em 15 minutos | Aceita |
| 007 | Observabilidade transversal: ID de correlação propagado por AsyncLocalStorage, `correlacaoId`/`causadoPor` no envelope, Decorator no EventBus e Proxy nas portas | Aceita |

### 9.4 Observabilidade: cada etapa visível

Em uma arquitetura orientada a eventos, o fluxo de um pedido fica espalhado por vários consumidores assíncronos. Sem rastreamento, não dá para provar em execução o que os diagramas prometem. A decisão (ADR-007) foi tornar cada etapa observável **sem aumentar o acoplamento entre módulos**:

| Mecanismo | Onde | O que registra |
|---|---|---|
| Middleware HTTP | `shared/http/rastreamentoHttp.ts` | Abre o fluxo, gera o `X-Correlacao-Id` e registra entrada, saída, status e usuário (senhas e tokens redigidos) |
| Decorator do EventBus | `shared/observabilidade/EventBusRastreado.ts` | Quem publicou, quem vai consumir, entrega, conclusão, falha isolada e contrato rejeitado |
| Proxy das portas | `shared/observabilidade/rastrearPorta.ts` | Chamada síncrona origem → destino, argumentos, retorno e tempo (o acoplamento temporal fica visível) |
| `Diario` injetado | serviços de cada módulo | Decisões de negócio: reserva tudo-ou-nada, transição de status, repasses, frete (Strategy), idempotência |
| AsyncLocalStorage | `shared/observabilidade/contexto.ts` | Propaga o ID de correlação por `await`/`setImmediate`; o envelope leva `correlacaoId` e `causadoPor` para funcionar também entre processos |

**Trade-offs.** O `shared` cresceu, mas continua sem importar módulos (R2), e cada módulo recebe só a interface `Diario`, que é muda por padrão. As métricas Ca/Ce/I não mudaram. O custo é um registro em memória por etapa, limitado a 3.000 entradas. Em produção, os mesmos pontos de extensão alimentariam OpenTelemetry ou um agregador de logs, e o painel (`/painel`) fica desligado com `NODE_ENV=production`.

---

## 10. Evolução e escalabilidade

A escalabilidade foi tratada como a característica principal. A arquitetura permite crescer em fases, **sem reescrita**:

| Fase | Situação | Arquitetura |
|---|---|---|
| **1: Lançamento** (protótipo atual) | Uma região, poucos produtores | Monólito modular com **instâncias stateless** (JWT, nenhuma sessão em memória) atrás de um **load balancer**; EventBus e repositórios em memória |
| **2: Crescimento regional** | Várias cidades, picos em feiras e safras | **RabbitMQ real** (`EVENT_BUS=rabbitmq`) com fila por consumidor e workers separados; **PostgreSQL com schema por módulo** (`docker/postgres/init.sql`); **Redis** como cache do catálogo (leitura intensa da vitrine) |
| **3: Escala estadual/nacional** | Muitos pedidos simultâneos, equipes maiores | **Extração como microsserviços** dos módulos com perfil de carga próprio: **Pagamentos** (segurança e auditoria), **Catálogo** (leitura intensa, réplicas e cache) e **Notificações** (rajadas de volume). Cada um com banco e deploy próprios |

**Por que esse caminho é viável:**

1. os módulos já não compartilham dados (repositório por módulo);
2. a comunicação já é por eventos e interfaces;
3. o Composition Root concentra as ligações: trocar `catalogoApi` por um cliente REST é uma mudança em `src/app.ts`;
4. a função de aptidão impede que novas dependências indevidas apareçam durante a evolução.

**Quantum arquitetural.** Richards e Ford definem *quantum arquitetural* como um artefato **implantável de forma independente**, com **alta coesão funcional** e **acoplamento síncrono** próprio (o que inclui o banco de dados). Hoje o sistema é **um único quantum**: um deploy e um banco, e todas as características arquiteturais valem para o conjunto. Ao extrair **Pagamentos** com banco próprio e comunicação apenas assíncrona, ele passa a ser **um quantum separado**, com características próprias (ex.: disponibilidade e segurança mais rígidas, auditoria), sem afetar o restante. Pagamentos é o primeiro candidato justamente porque já tem `Ca = Ce = 0`: nenhuma dependência síncrona entra ou sai dele.

---

## 11. Referências

- RICHARDS, Mark; FORD, Neal. *Fundamentos da Arquitetura de Software: uma abordagem de engenharia*. Rio de Janeiro: Alta Books, 2024.
- PAGE-JONES, Meilir. *What Every Programmer Should Know About Object-Oriented Design*. New York: Dorset House, 1995.
- FORD, Neal; PARSONS, Rebecca; KUA, Patrick. *Building Evolutionary Architectures*. Sebastopol: O'Reilly, 2017.
- BROWN, Simon. *The C4 model for visualising software architecture*. Disponível em: https://c4model.com.
