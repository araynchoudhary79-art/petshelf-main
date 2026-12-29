#!/bin/sh
set -eu

if [ -f "prisma/schema.prisma" ]; then
  echo "[api-entrypoint] Running Prisma migrations..."
  npx prisma migrate deploy
else
  echo "[api-entrypoint] Skipping Prisma migrations (prisma/schema.prisma not present)."
fi

echo "[api-entrypoint] Starting PetShelf API..."
exec node dist/main.js
