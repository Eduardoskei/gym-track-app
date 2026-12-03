# GymTrack Web

Interface web do GymTrack, feita em React, TypeScript e TanStack Start. Permite registrar treinos e acompanhar indicadores e medidas corporais em português.

## Tecnologias

- React 19 e TanStack Start/Router.
- TanStack Query para estado assíncrono.
- Tailwind CSS 4 e componentes Radix/shadcn.
- Recharts para gráficos e Axios para chamadas à API.
- Vitest e Testing Library para testes.

## Requisitos e configuração

Requer Node.js 24 ou superior e pnpm 11.25.0. Instale as dependências na raiz do monorepo e inicie a API conforme [apps/api/README.md](../api/README.md).

O endereço da API é configurado por `VITE_API_URL`. Sem essa variável, o frontend usa `http://localhost:3001`:

```sh
pnpm --filter web dev
```

Se precisar apontar para outra origem, defina `VITE_API_URL` em `apps/web/.env` (por exemplo, `VITE_API_URL=http://localhost:3001`). Preserve outras configurações locais já existentes nesse arquivo.

No desenvolvimento local, o Vite fica em `http://localhost:3000`. A API precisa permitir essa origem em `WEB_ORIGIN` e aceitar credenciais CORS para o refresh token.

## Funcionalidades

- Visão geral com frequência, duração, volume, recordes, metas semanais e medidas.
- Catálogo de exercícios e criação de exercícios personalizados.
- Criação e edição de fichas de treino.
- Registro de sessões, exercícios e séries, incluindo pausar, retomar e concluir.
- Histórico de sessões e exportação CSV.
- Evolução de métricas e gráficos por período.
- Perfil, medidas corporais e alternância entre temas claro e escuro.

Os indicadores são calculados com registros reais. O volume considera séries concluídas, efetivas e com carga; a estimativa de 1RM usa a fórmula de Epley para séries de até 10 repetições. Uma preferência visual de tema é salva no `localStorage`; os dados da conta e dos treinos são persistidos pela API.

## Autenticação e API

O access token fica em memória e é enviado como Bearer token. O refresh token fica em cookie HttpOnly; as requisições Axios incluem credenciais e tentam renovar a sessão após respostas `401`.

`VITE_API_URL` deve apontar para a origem da API, sem caminho adicional. Configure CORS no serviço API para a origem do frontend. A recuperação efetiva de senha, confirmação de e-mail e login Google ainda não estão disponíveis, pois dependem de integrações pendentes no backend.

## Comandos

Execute a partir da raiz do monorepo:

```sh
pnpm --filter web dev
pnpm --filter web build
pnpm --filter web lint
pnpm --filter web check-types
pnpm --filter web test
```

Para gerar uma build e servi-la localmente:

```sh
pnpm --filter web build
pnpm --filter web exec vite preview
```

## Referências

- [Documentação geral](../../README.md)
- [API](../api/README.md)
- [Requisitos do sistema](../../docs/requisito-sistema.txt)
- [Contrato de rotas e migração](../../docs/rotas-sistema-legado.txt)
