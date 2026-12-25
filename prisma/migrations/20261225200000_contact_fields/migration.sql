-- Leave historical address and fullName values intact. Split them on first edit.
ALTER TABLE "Customer"
  ADD COLUMN IF NOT EXISTS "firstName" TEXT,
  ADD COLUMN IF NOT EXISTS "lastName" TEXT,
  ADD COLUMN IF NOT EXISTS "street" TEXT,
  ADD COLUMN IF NOT EXISTS "buildingNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "apartmentNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "postalCode" TEXT,
  ADD COLUMN IF NOT EXISTS "city" TEXT;

ALTER TABLE "Supplier"
  ADD COLUMN IF NOT EXISTS "street" TEXT,
  ADD COLUMN IF NOT EXISTS "buildingNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "apartmentNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "postalCode" TEXT,
  ADD COLUMN IF NOT EXISTS "city" TEXT;
