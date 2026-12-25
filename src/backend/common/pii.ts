export function maskEmail(email: string | null | undefined): string {
  if (!email) {
    return '***';
  }
  const [local, domain] = email.split('@');
  if (!domain) {
    return '***';
  }
  const visible = local.slice(0, 1) || '*';
  return `${visible}***@${domain}`;
}

export function maskPhone(phone: string | null | undefined): string {
  if (!phone) {
    return '***';
  }
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 3) {
    return '***';
  }
  return `***${digits.slice(-3)}`;
}

export const MECHANIC_CUSTOMER_SELECT = {
  id: true,
  fullName: true,
  firstName: true,
  lastName: true,
  companyName: true,
} as const;

type CustomerLike = {
  id?: string;
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  companyName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  street?: string | null;
  buildingNumber?: string | null;
  apartmentNumber?: string | null;
  postalCode?: string | null;
  city?: string | null;
  nip?: string | null;
  notes?: string | null;
  [key: string]: unknown;
};

export function projectCustomerForRole<T extends CustomerLike>(
  customer: T | null | undefined,
  role?: string,
): T | null {
  if (!customer) {
    return null;
  }
  if (role !== 'MECHANIC') {
    return customer;
  }
  return {
    id: customer.id,
    fullName: customer.fullName,
    firstName: customer.firstName ?? null,
    lastName: customer.lastName ?? null,
    companyName: customer.companyName ?? null,
  } as T;
}

export function omitInvoiceForMechanic<T extends Record<string, unknown>>(
  order: T,
  role?: string,
): T {
  if (role !== 'MECHANIC') {
    return order;
  }
  const { invoiceId: _invoiceId, invoiceUrl: _invoiceUrl, ...rest } = order;
  return rest as T;
}
