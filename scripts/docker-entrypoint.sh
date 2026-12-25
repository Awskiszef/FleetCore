#!/bin/sh
set -e

echo "Checking database schema..."
HAS_TABLES=$(node -e '
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
p.$queryRawUnsafe("SELECT to_regclass(\x27public.\"User\"\x27)::text AS tbl")
  .then((r) => { console.log(r && r[0] && r[0].tbl ? "yes" : "no"); })
  .catch(() => { console.log("no"); })
  .finally(() => p.$disconnect());
')

if [ "$HAS_TABLES" != "yes" ]; then
  echo "Initializing database schema..."
  ./node_modules/.bin/prisma db push --skip-generate
else
  echo "Database tables already initialized, skipping db push."
fi

echo "Applying partial unique indexes..."
./node_modules/.bin/prisma db execute \
  --file prisma/migrations/20260713203130_partial_unique/migration.sql \
  --schema prisma/schema.prisma

echo "Applying appointments schema migration..."
./node_modules/.bin/prisma db execute \
  --file prisma/migrations/20261225180000_appointments/migration.sql \
  --schema prisma/schema.prisma

echo "Applying intake attachments schema migration..."
./node_modules/.bin/prisma db execute \
  --file prisma/migrations/20261225190000_intake_attachments/migration.sql \
  --schema prisma/schema.prisma

echo "Applying customer and supplier contact fields..."
./node_modules/.bin/prisma db execute \
  --file prisma/migrations/20261225200000_contact_fields/migration.sql \
  --schema prisma/schema.prisma

echo "Applying user tokenVersion for session revocation..."
./node_modules/.bin/prisma db execute \
  --file prisma/migrations/20261225210000_token_version/migration.sql \
  --schema prisma/schema.prisma

echo "Applying query performance indexes..."
./node_modules/.bin/prisma db execute \
  --file prisma/migrations/20261225220000_query_indexes/migration.sql \
  --schema prisma/schema.prisma

echo "Applying unique active repairOrderId index on appointments..."
./node_modules/.bin/prisma db execute \
  --file prisma/migrations/20261225220000_appointment_unique_order/migration.sql \
  --schema prisma/schema.prisma

echo "Applying database check constraints..."
node prisma/add-constraints.js

echo "Starting FleetCore on port ${PORT:-3000}..."
exec node dist/main
