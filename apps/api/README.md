# GymTrack API

NestJS API with PostgreSQL and Prisma. This service is being introduced alongside the current Supabase frontend.

## Local setup

```sh
cp .env.example .env
docker compose up -d
pnpm install --filter api...
pnpm --filter api exec prisma migrate deploy
pnpm --filter api dev
```

The API listens on `http://localhost:3001`; set a unique `JWT_ACCESS_SECRET` in `.env` before using authentication. The local Docker database is exposed on port `5433`.

Run the application tests with `pnpm --filter api test`. They start the Nest application with a mocked Prisma provider, so no database server is required.

Authenticated routes accept `Authorization: Bearer <accessToken>`. Refresh tokens are issued as HttpOnly cookies at `/auth`; browser callers must send credentials. Public catalog is available at `GET /catalog` and liveness/readiness at `/health` and `/health/ready`.

`/me/snapshot` is a temporary compatibility endpoint. Password recovery/email delivery and email verification are intentionally not enabled in this phase. Goals, offline batch synchronization and Google OAuth are outside this phase.
