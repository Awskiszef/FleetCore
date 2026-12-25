-- Session invalidation: bump tokenVersion to revoke outstanding JWTs.
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;
