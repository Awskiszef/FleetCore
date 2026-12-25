export interface User {
  id: string;
  email: string;
  fullName: string;
  role: string;
  mustChangePassword?: boolean;
  createdAt: string;
}

export interface AddressFields {
  street?: string | null;
  buildingNumber?: string | null;
  apartmentNumber?: string | null;
  postalCode?: string | null;
  city?: string | null;
}

export interface CompanyLookup extends AddressFields {
  name: string;
  address: string;
  source: "gus" | "mf" | "vies";
  isJdg?: boolean;
  firstName?: string;
  lastName?: string;
}

export interface Customer extends AddressFields {
  id: string;
  fullName: string;
  firstName?: string | null;
  lastName?: string | null;
  companyName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  nip?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface Vehicle {
  id: string;
  customerId: string;
  customer?: Customer;
  vin?: string | null;
  licensePlate?: string | null;
  make?: string | null;
  model?: string | null;
  generation?: string | null;
  productionYear?: number | null;
  engine?: string | null;
  engineCode?: string | null;
  horsepower?: number | null;
  fuelType?: string | null;
  transmission?: string | null;
  driveType?: string | null;
  bodyType?: string | null;
  color?: string | null;
  mileage?: number | null;
  registrationDate?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface RepairOrder {
  id: string;
  customerId: string;
  customer?: Customer;
  vehicleId: string;
  vehicle?: Vehicle;
  assignedMechanicId?: string | null;
  assignedMechanic?: User | null;
  status: string;
  reportedIssue: string;
  diagnosis?: string | null;
  mechanicNotes?: string | null;
  estimatedCost?: string | number | null;
  finalCost?: string | number | null;
  laborCost?: string | number | null;
  marginPercentage?: string | number | null;
  invoiceId?: string | null;
  invoiceUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  inventoryFinalizedAt?: string | null;
}

export interface Supplier extends AddressFields {
  id: string;
  name: string;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  nip?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface Part {
  id: string;
  name: string;
  oemNumber?: string | null;
  aftermarketNumber?: string | null;
  manufacturer?: string | null;
  supplierId?: string | null;
  supplier?: Supplier | null;
  unitPrice: string | number;
  quantity: number;
  reservedQuantity: number;
  barcode?: string | null;
  shelfLocation?: string | null;
  minQuantity: number;
  createdAt: string;
}

export interface InventoryTransaction {
  id: string;
  partId: string;
  part?: { id: string; name: string; oemNumber?: string | null };
  type: 'IN' | 'OUT' | 'RESERVE' | 'UNRESERVE';
  quantity: number;
  repairOrderId?: string | null;
  repairOrder?: { id: string; status: string } | null;
  userId?: string | null;
  user?: { id: string; fullName: string; email: string } | null;
  notes?: string | null;
  createdAt: string;
}

export type AppointmentStatus =
  | 'SCHEDULED'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

export interface Appointment {
  id: string;
  title: string;
  customerId?: string | null;
  customer?: Customer | null;
  vehicleId?: string | null;
  vehicle?: Vehicle | null;
  assignedMechanicId?: string | null;
  assignedMechanic?: { id: string; fullName: string; email?: string } | null;
  repairOrderId?: string | null;
  repairOrder?: { id: string; status: string } | null;
  bayName?: string | null;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  notes?: string | null;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  userId?: string | null;
  user?: { id: string; fullName: string; email: string; role: string } | null;
  action: string;
  entity: string;
  entityId?: string | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: string;
}
