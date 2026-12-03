# GymTrack

Monorepo do GymTrack gerenciado com pnpm e Turborepo.

## Estrutura

- `apps/web`: frontend React com TanStack Start.
- `packages/ui`: pacote reservado para componentes compartilhados futuros.
- `packages/eslint-config`: configurações compartilhadas de ESLint.
- `packages/typescript-config`: configurações compartilhadas de TypeScript.
- `docs`: requisitos e contrato planejado da API dedicada.

O frontend consome a API NestJS em `apps/api` usando Axios. O contrato documentado em
`docs/rotas-sistema-legado.txt` registra as rotas disponíveis e as funcionalidades ainda pendentes.

## Comandos

```sh
pnpm install
pnpm dev
pnpm build
pnpm check-types
pnpm test
pnpm lint
```

Para executar somente o frontend, acrescente `--filter=web` ao comando desejado.
