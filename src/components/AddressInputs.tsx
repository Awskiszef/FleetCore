import type { AddressFields } from "@/types/models";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function addressValues(source?: AddressFields) {
  return {
    street: source?.street ?? "",
    buildingNumber: source?.buildingNumber ?? "",
    apartmentNumber: source?.apartmentNumber ?? "",
    postalCode: source?.postalCode ?? "",
    city: source?.city ?? "",
  };
}

// On a different NIP, discard only values that still match the old lookup.
export function clearLookupAddress(current: AddressFields, source: AddressFields | null) {
  if (!source) return {};
  const next = addressValues(current);
  for (const key of Object.keys(next) as (keyof AddressFields)[]) {
    if (next[key] === source[key]) next[key] = "";
  }
  return next;
}

const inputs = [
  ["street", "Ulica", "np. Wiosenna", "col-span-6 sm:col-span-4"],
  ["buildingNumber", "Nr domu", "12A", "col-span-3 sm:col-span-1"],
  ["apartmentNumber", "Nr lokalu", "4", "col-span-3 sm:col-span-1"],
  ["postalCode", "Kod pocztowy", "00-000", "col-span-6 sm:col-span-2"],
  ["city", "Miejscowość", "np. Warszawa", "col-span-6 sm:col-span-4"],
] as const;

export function AddressInputs({
  value,
  onChange,
}: {
  value: AddressFields;
  onChange: (field: keyof AddressFields, next: string) => void;
}) {
  return (
    <fieldset className="min-w-0 border-t border-zinc-800 pt-3">
      <legend className="pr-3 text-xs font-medium text-zinc-400">Adres</legend>
      <div className="grid grid-cols-6 gap-x-3 gap-y-3">
        {inputs.map(([field, label, placeholder, columns]) => (
          <div className={`grid min-w-0 gap-1.5 ${columns}`} key={field}>
            <Label htmlFor={field} className="text-zinc-300 text-xs sm:text-sm">
              {label}
            </Label>
            <Input
              id={field}
              name={field}
              value={value[field] ?? ""}
              placeholder={placeholder}
              autoComplete={
                field === "postalCode" ? "postal-code" : field === "city" ? "address-level2" : "off"
              }
              onChange={(e) => onChange(field, e.target.value)}
              className="bg-zinc-900 border-zinc-800 focus-visible:ring-cyan-500"
            />
          </div>
        ))}
      </div>
    </fieldset>
  );
}
