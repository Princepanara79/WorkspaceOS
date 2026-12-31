# WorkshopOS

Multi-tenant SaaS for small and medium CNC machining, precision engineering, and job-work workshops.

## Prerequisites

- Node.js `>= 24`
- pnpm `>= 10`
- Docker & Docker Compose (PostgreSQL 16 + Mailcatcher)

## Local Setup

1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL and Mailcatcher:
   ```bash
   docker compose up -d
   ```
   Mailcatcher UI is available at `http://localhost:1080`.
3. Install dependencies:
   ```bash
   cd backend && pnpm install
   cd ../frontend && pnpm install
   ```
4. Run database migrations (uses `DATABASE_MIGRATOR_URL`):
   ```bash
   cd backend
   pnpm prisma:migrate:deploy
   ```
5. Start backend and frontend:
   ```bash
   # Terminal 1 (backend on :3001)
   cd backend && pnpm dev

   # Terminal 2 (frontend on :3000, proxies /api -> :3001)
   cd frontend && pnpm dev
   ```

## Testing

```bash
# Backend unit tests
cd backend && pnpm test

# Backend PostgreSQL RLS & security integration tests (requires running PostgreSQL)
cd backend && pnpm test:integration

# Frontend unit tests
cd frontend && pnpm test

# Playwright E2E tests (requires backend + frontend + PostgreSQL running)
cd frontend && pnpm test:e2e
```
