CREATE UNIQUE INDEX IF NOT EXISTS "Appointment_repairOrderId_active_idx"
  ON "Appointment"("repairOrderId")
  WHERE "repairOrderId" IS NOT NULL AND "deletedAt" IS NULL;
