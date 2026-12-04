# GymTrack API

API REST em NestJS para autenticação e gerenciamento dos dados do GymTrack. Usa PostgreSQL com Prisma e atende o frontend em `apps/web`.

## Tecnologias

- NestJS 11 e TypeScript.
- PostgreSQL e Prisma.
- JWT para access tokens e refresh tokens rotativos em cookie HttpOnly.
- Vitest e Supertest para testes de integração da aplicação.

## Requisitos

- Node.js 24 ou superior e pnpm 11.25.0.
- Docker com Docker Compose, ou uma instância PostgreSQL acessível.

## Configuração local

Execute os comandos a partir da raiz do monorepo:

```sh
pnpm install
docker compose -f apps/api/docker-compose.yml up -d
pnpm --filter api exec prisma migrate deploy
pnpm --filter api dev
```

Antes de iniciar, se `apps/api/.env` ainda não existir, crie-o a partir de `apps/api/.env.example`. Preserve configurações locais já existentes. A configuração padrão do Compose cria o banco `gymtrack` em `localhost:5433`.

Antes de usar autenticação, defina `JWT_ACCESS_SECRET` com um valor aleatório de pelo menos 32 caracteres. As variáveis disponíveis são:

| Variável                 | Uso                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------- |
| `DATABASE_URL`           | URL de conexão PostgreSQL usada pelo Prisma.                                       |
| `JWT_ACCESS_SECRET`      | Segredo para assinar access tokens.                                                |
| `JWT_ACCESS_TTL_SECONDS` | Duração do access token em segundos.                                               |
| `REFRESH_TOKEN_TTL_DAYS` | Duração do refresh token em dias.                                                  |
| `WEB_ORIGIN`             | Origem permitida pelo CORS; no desenvolvimento local, use `http://localhost:3000`. |
| `PORT`                   | Porta HTTP da API; padrão `3001`.                                                  |
| `NODE_ENV`               | Ambiente; controla, entre outros pontos, o atributo `Secure` do cookie.            |

Com a configuração padrão, a API responde em `http://localhost:3001`.

## Banco de dados

As migrações versionadas ficam em `prisma/migrations`. Para aplicar migrações pendentes:

```sh
pnpm --filter api exec prisma migrate deploy
```

O catálogo inicial de exercícios e grupos musculares é inserido pela migração de seed incluída no diretório de migrações. O schema está em `prisma/schema.prisma`.

Para criar uma conta de demonstração com oito semanas de treinos, medidas, ficha e metas, aplique as migrações e execute:

```sh
pnpm --filter api seed:demo
```

No login, use `demo@gymtrack.app` com a senha `GymTrackDemo2026!` ou selecione **Entrar com conta de demonstração**. A conta só é criada uma vez; executar o comando novamente não altera dados existentes.

## Áreas da API

As rotas privadas exigem `Authorization: Bearer <accessToken>`, exceto os endpoints públicos indicados.

| Área                | Rotas principais                                                                            | Acesso                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Saúde               | `GET /health`, `GET /health/ready`                                                          | Pública; readiness verifica o banco.                                   |
| Autenticação        | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me`                | `/auth/me` exige access token; refresh usa cookie.                     |
| Catálogo            | `GET /catalog`                                                                              | Público.                                                               |
| Perfil              | `/me/profile`, `/me/snapshot`                                                               | Privado; snapshot é compatibilidade temporária com o frontend.         |
| Exercícios e fichas | `/muscle-groups`, `/exercises`, `/workout-plans`                                            | Privado; exercícios públicos do catálogo são somente leitura.          |
| Sessões             | `/workout-sessions`                                                                         | Privado; inclui estado da sessão, séries, calendário e exportação CSV. |
| Medidas             | `/body-measurements`                                                                        | Privado; inclui exportação CSV.                                        |
| Análises            | `/analytics/dashboard`, `/analytics/evolution`, `/analytics/records`, `/analytics/insights` | Privado.                                                               |

As consultas privadas são limitadas ao usuário autenticado. Fichas e exercícios personalizados são arquivados ao excluir; sessões e medidas podem ser excluídas definitivamente.

## Sessão no navegador

Login e cadastro retornam um access token e gravam o refresh token em cookie HttpOnly com caminho `/auth`. O frontend deve enviar credenciais (`withCredentials`) e manter o access token em memória. O refresh token é rotacionado ao renovar a sessão. Em produção, `NODE_ENV=production` ativa `Secure` no cookie; configure também CORS com a origem exata do frontend.

Recuperação de senha, verificação de e-mail e reenvio de verificação ainda não estão integrados a um serviço de e-mail. Google OAuth não está implementado. `POST /auth/forgot-password` responde com mensagem genérica; as operações de redefinição e verificação retornam `501` enquanto não houver integração.

## Comandos

Execute a partir da raiz:

```sh
pnpm --filter api dev
pnpm --filter api build
pnpm lint:api
pnpm --filter api check-types
pnpm --filter api test
```

Os testes atuais usam um provider Prisma simulado; não precisam de servidor PostgreSQL.

## Referências

- [Documentação geral](../../README.md)
- [Requisitos do sistema](../../docs/requisito-sistema.txt)
- [Contrato de rotas e migração](../../docs/rotas-sistema-legado.txt)
