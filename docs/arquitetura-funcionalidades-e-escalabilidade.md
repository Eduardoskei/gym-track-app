# GymTrack: funcionalidades, arquitetura e escalabilidade

Este documento descreve o comportamento encontrado no código do repositório. Os arquivos em `docs/` com requisitos e rotas são referências de produto e migração; quando uma capacidade aparece apenas nesses documentos, ela está identificada como planejada ou pendente, não como implementada.

## Visão geral

GymTrack é uma aplicação de acompanhamento de treinos e medidas corporais, organizada como monorepo `pnpm` e orquestrada pelo Turborepo. A aplicação web React consome uma API REST NestJS; a API persiste os dados em PostgreSQL usando Prisma.

O backend está estruturado como um **monólito modular em estágio inicial**: há controladores por área funcional, mas todos são registrados em um único `AppModule`, usam diretamente o mesmo `PrismaService` e a maior parte das regras de negócio e consultas está nos próprios controladores. No frontend, páginas por rota compartilham uma feature `gymtrack`, um contexto de usuário/dados e funções de acesso à API.

## Mapa do repositório

```text
apps/
  api/
    prisma/                 Schema, migrações e seed de demonstração
    src/                    Bootstrap, controladores e infraestrutura da API
    src/test/               Testes de integração da aplicação
  web/
    src/routes/             Páginas TanStack Router
    src/features/gymtrack/  Estado, ações, métricas e componentes da feature
    src/lib/                Cliente HTTP, funções de consulta e utilitários
    src/components/ui/      Componentes visuais locais (Radix/shadcn)
    src/test/               Testes de rotas, autenticação, ações e métricas
packages/
  ui/                       Componentes compartilhados iniciais; não consumidos
  eslint-config/            Configuração de lint compartilhada
  typescript-config/        Configurações TypeScript compartilhadas
docs/                       Requisitos, rotas de referência e esta documentação
```

Arquivos de configuração importantes:

- [package.json](../package.json): scripts da raiz, Node e versão do pnpm.
- [turbo.json](../turbo.json): dependências e cache das tarefas `build`, `check-types`, `test` e `dev`.
- [apps/api/package.json](../apps/api/package.json) e [apps/web/package.json](../apps/web/package.json): dependências e scripts por aplicação.
- [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma): modelo relacional da API.

## Funcionalidades existentes

### Conta e sessão de autenticação

- Cadastro com nome, e-mail e senha; e-mail é normalizado para minúsculas e a senha é armazenada com hash bcrypt.
- Login por e-mail e senha.
- Access token JWT enviado pelo frontend como Bearer token; duração configurável por `JWT_ACCESS_TTL_SECONDS` (padrão de 15 minutos).
- Refresh token aleatório, armazenado no banco como SHA-256 e entregue em cookie HttpOnly com caminho `/auth`; o endpoint renova e revoga o token anterior em transação.
- Logout revoga o refresh token e remove o cookie.
- Consulta de identidade autenticada (`/auth/me`).
- A interface tenta restaurar a sessão via refresh ao carregar e mantém o access token em memória. Requisições Axios com resposta 401 tentam renovar e repetir a chamada.
- Existe fluxo de entrada na conta de demonstração, criado pelo seed `pnpm --filter api seed:demo`.

**Ainda não disponível:** recuperação efetiva de senha, envio de e-mail, verificação de e-mail e OAuth Google. `forgot-password` apenas responde de forma genérica; reset e verificação respondem 501. A tabela de tokens de reset existe no schema, mas não há fluxo ativo usando-a.

### Catálogo e exercícios

- Catálogo público de exercícios e grupos musculares, sem autenticação para leitura.
- Exercícios do catálogo são somente leitura; usuários autenticados podem criar, editar, arquivar e restaurar exercícios próprios.
- Exercícios podem conter descrição, grupo muscular principal e secundários, equipamento, tipo e modalidade de registro (`load`, `bodyweight`, `duration`).
- As relações exercício-grupos musculares são persistidas em `ExerciseMuscleGroup`.

### Fichas de treino

- Criar, consultar, editar, duplicar, arquivar e restaurar fichas próprias.
- Uma ficha contém nome, descrição, dias da semana, observações e exercícios ordenados.
- Cada exercício planejado pode definir número de séries e repetições, carga prevista e descanso.
- Criação, atualização e duplicação usam transações para manter a ficha e seus itens consistentes.
- Arquivamento preserva a ficha em vez de removê-la fisicamente.

### Registro e histórico de sessões

- Iniciar treino baseado em ficha ou treino livre.
- Ao criar uma sessão baseada em ficha, o backend valida a propriedade da ficha e copia seus exercícios/atributos para a sessão, preservando um snapshot histórico.
- Consultar a sessão ativa/pausada, histórico com filtros e detalhes de sessão.
- Adicionar, atualizar e remover exercícios e séries durante a sessão.
- Pausar, retomar, concluir e cancelar; o backend acumula o tempo decorrido a partir dos timestamps.
- Autosave de séries por `PUT`; criação de série e medida aceita identificador de cliente, com restrição única para evitar duplicidade por usuário.
- Editar nome e observações e excluir sessão com seus dados relacionados.
- Consultar resumo pós-treino, calendário de sessões e exportação CSV no backend.

### Perfil e medidas corporais

- Consultar/editar nome, data de nascimento, altura, objetivo, meta semanal e peso-alvo.
- Criar, editar, listar e excluir medidas corporais, incluindo peso, percentual de gordura, cintura, abdômen, tórax, braços, coxas e panturrilha.
- Exportar medidas em CSV.
- IMC pode ser calculado quando há altura no perfil e peso em uma medição.

### Dashboard, métricas e evolução

- Dashboard da API calcula sessões, minutos, duração média, volume, recordes da semana, peso/IMC, meta semanal e comparação com o período semanal equivalente anterior.
- API expõe recordes pessoais, insights, última performance por exercício e séries de evolução por período/métrica.
- A interface exibe frequência, duração, volume, peso/IMC, meta e comparações, além de gráficos e recordes.
- Volume: soma carga × repetições em séries efetivas concluídas; aquecimentos e exercícios de duração não entram.
- Estimativa de 1RM: fórmula de Epley para 1 a 10 repetições.
- Comparação percentual retorna ausência de variação quando o denominador é zero.
- Exportação de sessões e medidas também é feita pelo frontend a partir dos dados já carregados.

## Rotas da aplicação web

| Rota              | Conteúdo                                                           |
| ----------------- | ------------------------------------------------------------------ |
| `/`               | Visão geral, KPIs e insights simples calculados no cliente         |
| `/treinos`        | Catálogo/gestão de exercícios e fichas                             |
| `/registrar`      | Início e edição de sessão, exercícios e séries                     |
| `/historico`      | Histórico, calendário e exportação de sessões                      |
| `/evolucao`       | Gráficos e comparações de evolução                                 |
| `/perfil`         | Perfil, medidas corporais e exportação                             |
| `/reset-password` | Página de redefinição; o backend ainda não oferece o fluxo efetivo |

A navegação e as rotas são definidas por TanStack Router; a árvore gerada (`routeTree.gen.ts`) é artefato do roteador. A experiência usa componentes Radix/shadcn locais, Tailwind CSS, Recharts, Lucide, Sonner e tema claro/escuro salvo em `localStorage`. Esse armazenamento local é uma preferência visual, não o armazenamento principal dos dados de treino.

## API existente

Rotas privadas usam `Authorization: Bearer <accessToken>`, exceto `/catalog`, `/health` e as operações públicas de autenticação. As consultas privadas derivam o `userId` do JWT.

| Área                        | Operações disponíveis                                                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saúde                       | `GET /health`, `GET /health/ready` (readiness consulta o PostgreSQL)                                                                                                                                 |
| Autenticação                | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`; `GET /auth/me`; endpoints de recuperação/verificação ainda não implementados plenamente                                       |
| Catálogo                    | `GET /catalog`, `GET /muscle-groups`                                                                                                                                                                 |
| Perfil/compatibilidade      | `GET/PATCH /me/profile`, `GET /me/snapshot`                                                                                                                                                          |
| Exercícios                  | `GET /exercises`, `GET /exercises/:id`, `POST /exercises`, `PATCH /exercises/:id`, `DELETE /exercises/:id`, `POST /exercises/:id/restore`                                                            |
| Fichas                      | `GET /workout-plans`, `GET /workout-plans/:id`, `POST /workout-plans`, `PUT /workout-plans/:id`, `POST /workout-plans/:id/duplicate`, `DELETE /workout-plans/:id`, `POST /workout-plans/:id/restore` |
| Sessões                     | `GET /workout-sessions`, `/active`, `/:id`, `/:id/summary`, `/calendar`, `/export.csv`; `POST /workout-sessions`, `/:id/pause`, `/:id/resume`, `/:id/complete`, `/:id/cancel`; `PATCH/DELETE /:id`   |
| Exercícios/séries da sessão | Criar/editar/remover em `/workout-sessions/:sessionId/exercises` e `/workout-sessions/:sessionId/exercises/:exerciseId/sets`                                                                         |
| Medidas                     | `GET /body-measurements`, `GET /:id`, `POST /`, `PATCH/DELETE /:id`, `GET /export.csv`                                                                                                               |
| Analytics                   | `GET /analytics/dashboard`, `/evolution`, `/records`, `/insights`, `/exercises/:id/last-performance`                                                                                                 |

Os filtros, formatos de payload e transições de estado estão descritos no [contrato de rotas](rotas-sistema-legado.txt). Esse arquivo contém decisões de referência e requisitos para evolução; confira o controlador antes de depender de qualquer detalhe específico ainda não exercitado pela interface.

## Modelo de dados

O schema usa UUIDs, enums para modalidade de registro/status/tipo de meta, chaves estrangeiras, timestamps, índices e restrições únicas. Entidades principais:

| Entidade                                                  | Responsabilidade                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `User`, `Profile`                                         | Conta e dados pessoais/meta semanal                                                  |
| `RefreshToken`, `PasswordResetToken`                      | Ciclo de tokens de autenticação; reset está preparado no schema, sem fluxo funcional |
| `MuscleGroup`, `Exercise`, `ExerciseMuscleGroup`          | Catálogo público e exercícios personalizados                                         |
| `WorkoutPlan`, `WorkoutPlanExercise`                      | Planejamento das fichas e itens ordenados                                            |
| `WorkoutSession`, `WorkoutSessionExercise`, `ExerciseSet` | Execução, snapshot do exercício, cronologia e valores das séries                     |
| `BodyMeasurement`                                         | Histórico de medidas por usuário                                                     |
| `Goal`                                                    | Estrutura de metas (`weight`, `load`, `sessions`), ainda sem telas/rotas de gestão   |

O schema mantém planejamento e execução separados; snapshots nos exercícios de sessão preservam o nome, grupo, modalidade e descanso apesar de mudanças posteriores no catálogo. Exercícios e fichas têm arquivamento lógico; sessão e medidas podem ser excluídas.

## Fluxo dos dados

```text
Rota React
  -> GymContext / TanStack Query
  -> ações de domínio em features/gymtrack/actions.ts
  -> cliente Axios (Bearer + cookie de refresh)
  -> controlador NestJS + JwtAuthGuard/ValidationPipe
  -> PrismaService
  -> PostgreSQL
```

O `GymContext` centraliza identidade, catálogo e snapshot; `run()` executa mutações, invalida a consulta do snapshot e apresenta notificações. O acesso aos dados usa TanStack Query, porém há uma consulta agregada `GET /me/snapshot` para abastecer várias páginas. Os cálculos reutilizáveis da UI ficam em `metrics.ts`; consultas/mutações HTTP ficam em `lib/gym.functions.ts`, `lib/api.ts` e `features/gymtrack/actions.ts`.

No backend, `main.ts` configura cookie parser, CORS, validação global (transform, whitelist e rejeição de campos extras), filtro de erros e porta. `JwtAuthGuard` valida tokens Bearer. `PrismaService` gerencia conexão e encerramento do cliente PostgreSQL. A aplicação fornece um teste de integração com Prisma simulado; o frontend tem testes de métricas, autenticação, rotas e ações da API.

## Padrões e limites arquiteturais atuais

- **Monólito modular:** uma implantação NestJS e um banco compartilhado; controllers representam áreas, mas módulos de domínio Nest ainda não foram separados.
- **Controlador concentra responsabilidades:** alguns controladores misturam validação, regras de negócio, autorização por propriedade, consulta Prisma, transação e formatação de resposta.
- **Acesso a dados centralizado tecnicamente, não por domínio:** um único `PrismaService`, sem repositórios/serviços de aplicação explícitos para a maioria das áreas.
- **Contrato de snapshot:** `/me/snapshot` converte propriedades Prisma para `snake_case` para manter compatibilidade com os tipos antigos da UI.
- **Analytics híbrido:** há endpoints de analytics no backend, mas as telas atuais usam os dados do snapshot e funções locais para boa parte dos cálculos.
- **Sem fila ou cache distribuído:** não foram encontrados workers, broker, cache de aplicação ou processamento assíncrono.
- **Sem PWA/offline implementado:** não há service worker, fila local de mutações nem sincronização offline. O identificador de cliente nas séries/medidas é idempotência pontual, não sincronização offline completa.
- **Metas persistidas, não produto funcional:** `Goal` existe no schema, sem endpoints dedicados ou tela de gestão identificados.

## Escalabilidade: pontos de atenção e caminhos de evolução

As sugestões abaixo são evolutivas; não implicam que o MVP precise ser dividido em serviços.

### 1. Reduzir o custo de leitura do histórico

`GET /me/snapshot` busca todas as fichas, sessões, exercícios, séries e medidas do usuário, sem paginação, e entrega o conjunto à aplicação. Isso torna o tempo de resposta, memória e payload crescentes com o histórico individual; também amplia a quantidade de dados baixados a cada invalidação do contexto.

**Direção:** migrar telas para consultas específicas paginadas (histórico, sessões, medidas), mantendo snapshot apenas como compatibilidade temporária. Usar os endpoints analíticos para agregar no servidor; adicionar limites máximos de página e filtros temporais. Medir payload, latência e número de consultas antes/depois.

### 2. Evitar recálculo integral de recordes e analytics

O cálculo de recordes percorre sessões concluídas e séries associadas. Conforme o histórico cresce, uma chamada repetida pode ler uma grande porção das tabelas e executar o cálculo novamente. Os índices atuais ajudam principalmente por usuário/data e por relações, mas ainda é necessário observar os planos de consulta reais.

**Direção:** primeiro restringir queries por período, usuário e exercício e projetar somente colunas necessárias; verificar `EXPLAIN ANALYZE` com dados representativos. Se a latência justificar, adicionar agregados/projeções atualizadas por evento transacional ou tarefa em background, mantendo os registros originais como fonte da verdade. Não armazenar métricas derivadas antes de medir a necessidade.

### 3. Dar limites de domínio e transação à lógica da API

Controllers acoplados diretamente ao Prisma tornam maiores mudanças de regra e testes mais difíceis, e aumentam a chance de caminhos diferentes aplicarem autorização ou transação de forma inconsistente.

**Direção:** crescer como monólito modular por capacidade (`auth`, `training`, `sessions`, `measurements`, `analytics`). Manter controller como adaptador HTTP e mover operações que têm regras/transações relevantes para serviços de aplicação por domínio. Cada módulo deve expor uma API pequena e ser dono das próprias gravações. Não é necessário adicionar repositório/interface para cada chamada Prisma.

### 4. Proteger consistência sob concorrência e autosave

Há transações em fluxos críticos de fichas e refresh, além de unicidade por `clientId` para séries e medidas. Para múltiplos dispositivos, requisições concorrentes podem atualizar a mesma série ou iniciar sessões ao mesmo tempo; idempotência de criação não equivale a controle de versão para edição.

**Direção:** confirmar no banco a regra de sessão ativa única por usuário (incluindo sessões pausadas) e tornar a transição atômica. Para conflitos de edição, considerar versão/`updatedAt` condicional e resposta explícita de conflito. Preservar transações para criação da sessão e cópia de ficha; exercitar idempotência com chamadas concorrentes.

### 5. Operação e escala horizontal

O readiness verifica conexão ao banco; não há neste código definição de limites do pool, observabilidade de métricas/traces, rate limiting, filas ou política operacional de migração/rollback. A API é stateless para access tokens, mas o estado de refresh reside no PostgreSQL. Múltiplas réplicas são viáveis desde que usem configuração consistente e o banco suporte o pool agregado.

**Direção:** acompanhar latência/erros por rota, saturação do pool e consultas lentas; definir limites do pool de acordo com réplicas e capacidade do PostgreSQL; aplicar migrations como etapa controlada de entrega. Adicionar rate limit sobretudo em login/refresh e configurar CORS para a origem real do frontend. Só introduzir cache/fila quando houver carga ou trabalho que justifique invalidação e consistência adicionais.

### 6. Preservar fronteiras de segurança

O modelo de dados inclui `userId` em dados privados e o guard cria a identidade a partir do JWT. Novas rotas devem sempre derivar o dono no servidor, nunca aceitar o `userId` do corpo como fonte de autorização. Catálogo é a exceção pública. Sessões, exportações, agregações e consultas por ID devem manter escopo de usuário em todas as relações.

## Capacidades ausentes ou parciais em relação aos requisitos

- Recuperação/reset real de senha, confirmação/reenvio de e-mail e OAuth Google.
- PWA, instalação, service worker e sincronização offline durável.
- Gestão funcional de metas `Goal`.
- Edição de histórico de séries concluídas depois da sessão — verificar os estados permitidos pelo backend ao ampliar essa experiência.
- Paginação consumida pela UI: mesmo que algumas rotas aceitem filtros/cursor, o frontend atual depende do snapshot global.
- Parte das análises é servida pela API, mas ainda não consumida pelas telas; a UI também calcula exportação e insights localmente.

## Desenvolvimento e validação

Requisitos locais e comandos estão descritos em [README.md](../README.md), [API README](../apps/api/README.md) e [Web README](../apps/web/README.md). Comandos de raiz disponíveis incluem `pnpm dev`, `pnpm build`, `pnpm lint`, `pnpm check-types` e `pnpm test`; há comandos filtrados por aplicação. As migrações ficam em `apps/api/prisma/migrations` e devem ser aplicadas ao banco de desenvolvimento antes de usar a API.

## Como usar este documento na ideação

Antes de propor uma funcionalidade, identificar a capacidade dona dos dados, o fluxo de tela/API, as regras que precisam permanecer verdadeiras, o impacto nas consultas e o comportamento sem histórico/dados. Distinguir claramente planejamento de sessão executada, dados pessoais de catálogo público e requisitos já implementados de trabalho futuro. Atualizar este documento junto com mudanças de contrato, modelo de dados ou comportamento relevante.
