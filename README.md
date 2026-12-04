# GymTrack

Aplicação web para registrar treinos, acompanhar medidas corporais e analisar a evolução com base nos dados reais de cada usuário. O repositório é um monorepo `pnpm` orquestrado pelo Turborepo.

## Aplicações

| Caminho                      | Descrição                                                                           |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| `apps/web`                   | Interface React com TanStack Start, TanStack Router, TanStack Query e Tailwind CSS. |
| `apps/api`                   | API NestJS com autenticação JWT, PostgreSQL e Prisma.                               |
| `packages/ui`                | Pacote inicial de componentes React; ainda não integrado ao frontend principal.     |
| `packages/typescript-config` | Configurações compartilhadas do TypeScript.                                         |
| `docs`                       | Requisitos do produto e contrato de rotas de referência.                            |

O Biome centraliza lint e formatação no arquivo `biome.json` da raiz.

O frontend se comunica com a API própria. A API usa access tokens Bearer e refresh tokens em cookie HttpOnly; os dados de treino e perfil são persistidos no PostgreSQL.

## Requisitos

- Node.js 24 ou superior.
- pnpm 11.25.0, conforme `packageManager` no `package.json` raiz.
- Docker com Docker Compose para executar o PostgreSQL local.

## Configuração local

Na raiz do repositório, instale as dependências:

```sh
pnpm install
```

Configure e inicie o banco da API:

```sh
docker compose -f apps/api/docker-compose.yml up -d
pnpm --filter api exec prisma migrate deploy
```

Se `apps/api/.env` ainda não existir, crie-o a partir de `apps/api/.env.example`. Preserve configurações locais já existentes.

Antes de usar autenticação, substitua `JWT_ACCESS_SECRET` em `apps/api/.env` por um segredo aleatório com pelo menos 32 caracteres. Para desenvolvimento local, configure `WEB_ORIGIN=http://localhost:3000`.

Inicie os serviços em terminais separados:

```sh
pnpm --filter api dev
pnpm --filter web dev
```

A interface fica em `http://localhost:3000` e a API em `http://localhost:3001`. O frontend usa `http://localhost:3001` como valor padrão de `VITE_API_URL`; defina essa variável em `apps/web/.env` quando a API estiver em outro endereço.

## Comandos do monorepo

Execute na raiz. Os comandos sem filtro são orquestrados pelo Turborepo:

```sh
pnpm dev
pnpm build
pnpm lint
pnpm check-types
pnpm test
```

Para executar um script em um único serviço, use `pnpm --filter <pacote> <script>`, por exemplo:

```sh
pnpm --filter web test
pnpm lint:api
```

Os scripts disponíveis em `web` e `api` incluem `dev`, `build`, `check-types` e `test`. Para lint, use `pnpm lint:api` ou `pnpm lint:web` na raiz.

## Funcionalidades atuais

- Cadastro, login, renovação de sessão e logout.
- Catálogo público e exercícios personalizados.
- Fichas de treino e registro de sessões, exercícios e séries.
- Histórico, perfil e medidas corporais.
- Dashboard, métricas de evolução, recordes e exportação CSV.

Recuperação efetiva de senha, confirmação de e-mail e login Google dependem de integrações ainda não habilitadas na API. Metas e sincronização offline também não fazem parte do fluxo atual.

## Documentação

- [API](apps/api/README.md)
- [Web](apps/web/README.md)
- [Requisitos do sistema](docs/requisito-sistema.txt)
- [Rotas e migração da API](docs/rotas-sistema-legado.txt)
