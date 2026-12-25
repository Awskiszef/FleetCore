const keys = [
  'street',
  'buildingNumber',
  'apartmentNumber',
  'postalCode',
  'city',
] as const;

export type AddressFields = Record<(typeof keys)[number], string | null>;
type AddressInput = Partial<AddressFields> & { address?: string | null };

export function streetLine(parts: AddressFields): string {
  const number = parts.apartmentNumber
    ? parts.buildingNumber
      ? `${parts.buildingNumber}/${parts.apartmentNumber}`
      : `lok. ${parts.apartmentNumber}`
    : parts.buildingNumber;
  return [parts.street, number].filter(Boolean).join(' ');
}

export function formatAddress(parts: AddressFields): string {
  const locality = [parts.postalCode, parts.city].filter(Boolean).join(' ');
  return [streetLine(parts), locality].filter(Boolean).join(', ');
}

// MF, VIES and older records can contain just one line, in either order.
export function splitAddress(value?: string | null): AddressFields {
  let line = (value || '').trim().replace(/\s*\r?\n\s*/g, ', ');
  let city: string | null = null;
  let postalCode: string | null = null;
  const postal =
    /(?:^|[\s,])(?:PL-)?(\d{2}-\d{3}|\d{3} \d{2}|\d{4,5})(?=\s|,|$)/i.exec(
      line,
    );
  if (postal) {
    postalCode = postal[1];
    const before = line.slice(0, postal.index).replace(/[,\s]+$/, '');
    const after = line
      .slice(postal.index + postal[0].length)
      .replace(/^[,\s]+/, '');
    const [locality, ...rest] = after.split(/,\s*/);
    city = locality || null;
    line = [before, ...rest].filter(Boolean).join(', ');
  } else if (line.includes(',')) {
    const fields = line.split(/,\s*/);
    city = fields.pop()?.trim() || null;
    line = fields.join(', ');
  }

  line = line.replace(/^ul\/\s*/i, 'ul. ').trim();
  const house =
    /(?:^|\s)(\d+(?:-\d+)?\s?\p{L}?)(?:\s*(?:\/|(?:lok(?:al)?|m)\.?\s*)\s*(\d+\p{L}?))?$/iu.exec(
      line,
    );
  return {
    street: (house ? line.slice(0, house.index).trim() : line) || null,
    buildingNumber: house?.[1]?.trim() || null,
    apartmentNumber: house?.[2] || null,
    postalCode,
    city,
  };
}

export function readAddress(input: AddressInput): AddressFields {
  if (!keys.some((key) => input[key]?.trim()))
    return splitAddress(input.address);
  return {
    street: input.street?.trim() || null,
    buildingNumber: input.buildingNumber?.trim() || null,
    apartmentNumber: input.apartmentNumber?.trim() || null,
    postalCode: input.postalCode?.trim() || null,
    city: input.city?.trim() || null,
  };
}

// A missing PATCH field keeps its old value. An explicit empty field clears it.
export function addressForWrite(input: AddressInput, previous?: AddressInput) {
  if (!keys.some((key) => input[key] !== undefined)) {
    if (input.address === undefined) return {};
    return {
      ...splitAddress(input.address),
      address: input.address?.trim() || null,
    };
  }
  const old = readAddress(previous ?? {});
  const parts = { ...old };
  for (const key of keys) {
    if (input[key] !== undefined) parts[key] = input[key]?.trim() || null;
  }
  if (previous?.address && keys.every((key) => old[key] === parts[key])) {
    return { ...parts, address: previous.address };
  }
  return { ...parts, address: formatAddress(parts) || null };
}
