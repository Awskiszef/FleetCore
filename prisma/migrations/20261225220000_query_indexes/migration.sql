-- Idempotent indexes for foreign keys and frequent filters.
CREATE INDEX IF NOT EXISTS "Vehicle_customerId_idx" ON "Vehicle"("customerId");
CREATE INDEX IF NOT EXISTS "RepairOrder_customerId_idx" ON "RepairOrder"("customerId");
CREATE INDEX IF NOT EXISTS "RepairOrder_vehicleId_idx" ON "RepairOrder"("vehicleId");
CREATE INDEX IF NOT EXISTS "RepairOrder_assignedMechanicId_idx" ON "RepairOrder"("assignedMechanicId");
CREATE INDEX IF NOT EXISTS "Estimate_repairOrderId_idx" ON "Estimate"("repairOrderId");
CREATE INDEX IF NOT EXISTS "Part_supplierId_idx" ON "Part"("supplierId");
CREATE INDEX IF NOT EXISTS "Attachment_entityType_entityId_idx" ON "Attachment"("entityType", "entityId");
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_userId_idx" ON "AuditLog"("userId");
CREATE INDEX IF NOT EXISTS "FleetVehicleLog_fleetVehicleId_idx" ON "FleetVehicleLog"("fleetVehicleId");
