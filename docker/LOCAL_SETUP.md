# PetShelf Local Developer Setup

This guide gets all local infrastructure services running with a single command.

## Prerequisites

- **Docker Engine** & **Docker Compose v2** (`docker compose version`)
- **Node.js** `>= 22`
- **pnpm** `12.30.1` (`corepack enable` or `npm i -g pnpm@12.30.1`)

## 1. Configure Environment Variables

Copy `apps/api/.env.example` to `apps/api/.env` and align local service settings:

- `PORT=4000`
- `DATABASE_URL=postgresql://petshelf:petshelf_dev_password@localhost:5432/petshelf`
- `REDIS_URL=redis://localhost:6379`
- `R2_ENDPOINT=http://localhost:9000`
- `R2_FORCE_PATH_STYLE=true`
- `R2_ACCESS_KEY_ID=local_r2_access_key`
- `R2_SECRET_ACCESS_KEY=local_r2_secret_key`
- `R2_BUCKET_PUBLIC=petshelf-public-dev`
- `R2_BUCKET_PRIVATE=petshelf-private-dev`

## 2. Start Local Infrastructure

```bash
docker compose up -d
```

| Service      | Image                | Local Endpoint              | Notes                                      |
| ------------ | -------------------- | --------------------------- | ------------------------------------------ |
| `postgres`   | `postgres:16-alpine` | `localhost:5432`            | Database `petshelf` with persistent volume |
| `redis`      | `redis:7-alpine`     | `localhost:6379`            | Append-only persistence enabled            |
| `minio`      | `minio/minio:latest` | API `http://localhost:9000` | Console: `http://localhost:9001`           |
| `minio-init` | `minio/mc:latest`    | _(one-shot init job)_       | Creates both R2-equivalent buckets         |

### Initialized MinIO Buckets

- `petshelf-public-dev` — **public-read** (`download` policy) for optimized product images
- `petshelf-private-dev` — **private** (`none` policy) for seller KYC documents and return proofs (presigned URLs only)

Verify health and init output:

```bash
docker compose ps
docker compose logs minio-init
```

## 3. Migrate, Seed & Run Apps

```bash
pnpm install --frozen-lockfile
pnpm --filter @petshelf/api exec prisma migrate deploy
pnpm --filter @petshelf/api exec prisma db seed
pnpm dev
```

- **Web (`apps/web`):** `http://localhost:3000`
- **API (`apps/api`):** `http://localhost:4000`
- **Health:** `http://localhost:4000/health`

## 4. Common Commands

```bash
docker compose down      # Stop services (keeps data volumes)
docker compose down -v   # Stop services and wipe local data volumes
docker compose logs -f postgres
```
