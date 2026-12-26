import { useState, type FormEvent } from "react";
import { Loader2, SearchCode } from "lucide-react";
import { toast } from "sonner";
import type { CompanyLookup, Customer } from "@/types/models";
import { useNipLookup } from "@/lib/use-nip-lookup";
import { AddressInputs, addressValues, clearLookupAddress } from "@/components/AddressInputs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function initialForm(customer?: Customer) {
  const [first, ...rest] = (customer?.fullName ?? "").trim().split(/\s+/);
  const nip = customer?.nip ?? "";
  const foreign = /^(?!PL)[A-Z]{2}/i.test(nip);
  return {
    type: foreign ? "foreign_company" : nip || customer?.companyName ? "company" : "individual",
    nip,
    companyName: customer?.companyName ?? "",
    firstName: customer?.firstName ?? first,
    lastName: customer?.lastName ?? rest.join(" "),
    email: customer?.email ?? "",
    phone: customer?.phone ?? "",
    ...addressValues(customer),
  };
}

const inputStyle = "bg-zinc-900 border-zinc-800 focus-visible:ring-cyan-500";
const contactFields = [
  ["firstName", "Imię", "text", "given-name"],
  ["lastName", "Nazwisko", "text", "family-name"],
  ["email", "E-mail", "email", "email"],
  ["phone", "Telefon", "tel", "tel"],
] as const;

export function CustomerDialog({
  customer,
  onClose,
  onSaved,
}: {
  customer?: Customer;
  onClose: () => void;
  onSaved: (saved: Customer) => void;
}) {
  const [form, setForm] = useState(() => initialForm(customer));
  const [submitting, setSubmitting] = useState(false);
  const { lookup, cancelLookup, isFetchingNip, source } = useNipLookup();
  const business = form.type !== "individual";

  function change(field: keyof typeof form, value: string) {
    if (field === "nip" || field === "type") {
      cancelLookup();
      setForm((current) => ({
        ...current,
        ...clearLookupAddress(current, source),
        companyName: current.companyName === source?.name ? "" : current.companyName,
        firstName: current.firstName === source?.firstName ? "" : current.firstName,
        lastName: current.lastName === source?.lastName ? "" : current.lastName,
        [field]: value,
      }));
    } else {
      setForm((current) => ({ ...current, [field]: value }));
    }
  }

  function applyCompany(data: CompanyLookup, nip: string) {
    setForm((current) => {
      const ownerMatches =
        (!current.firstName.trim() || current.firstName === data.firstName) &&
        (!current.lastName.trim() || current.lastName === data.lastName);
      return {
        ...current,
        nip,
        companyName: data.name,
        ...(data.address ? addressValues(data) : {}),
        ...(ownerMatches && data.isJdg && data.firstName && data.lastName
          ? { firstName: data.firstName, lastName: data.lastName }
          : {}),
      };
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || isFetchingNip) return;
    const { type, firstName, lastName, companyName, nip, phone, email, ...address } = form;
    const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
    if (!fullName || (!customer && (!firstName.trim() || !lastName.trim()))) {
      toast.error("Uzupełnij imię i nazwisko.");
      return;
    }
    setSubmitting(true);
    try {
      const base = process.env.NEXT_PUBLIC_API_URL || "/api";
      const response = await fetch(customer ? `${base}/customers/${customer.id}` : `${base}/customers`, {
        method: customer ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          fullName,
          companyName: type !== "individual" ? companyName.trim() || null : null,
          nip: type !== "individual" ? nip.trim() || null : null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          ...address,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        toast.error([result.message].flat().join(" ") || "Nie udało się zapisać klienta.");
        return;
      }
      onSaved(result);
      toast.success(customer ? "Dane klienta zostały zaktualizowane." : "Dodano klienta.");
      onClose();
    } catch {
      toast.error("Błąd połączenia podczas zapisywania klienta.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !submitting) onClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto bg-zinc-950 border-zinc-800 text-zinc-100 sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="text-xl text-cyan-400">
            {customer ? "Edytuj dane klienta" : "Dodaj klienta"}
          </DialogTitle>
          <DialogDescription className="text-zinc-400">
            {form.type === "company"
              ? "Pobierz dane po NIP. Dla JDG uzupełnimy też dane właściciela."
              : "Wprowadź dane kontaktowe i adres klienta."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="customerType" className="text-zinc-300">
              Typ klienta
            </Label>
            <select
              id="customerType"
              className="h-9 w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 focus-visible:outline-cyan-500"
              value={form.type}
              onChange={(e) => change("type", e.target.value)}
            >
              <option value="individual">Osoba prywatna</option>
              <option value="company">Firma (Polska)</option>
              <option value="foreign_company">Firma (Zagraniczna)</option>
            </select>
          </div>
          {business && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="nip" className="text-zinc-300">
                  NIP
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="nip"
                    className={`${inputStyle} min-w-0 flex-1`}
                    value={form.nip}
                    onChange={(e) => change("nip", e.target.value)}
                  />
                  {form.type === "company" && (
                    <Button
                      type="button"
                      onClick={() => lookup(form.nip, applyCompany)}
                      disabled={isFetchingNip || submitting}
                      className="shrink-0 bg-zinc-800 hover:bg-zinc-700 text-cyan-400 border border-cyan-500/30"
                    >
                      {isFetchingNip ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <SearchCode className="size-4" />
                      )}
                      Pobierz GUS
                    </Button>
                  )}
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="companyName" className="text-zinc-300">
                  Nazwa firmy
                </Label>
                <Input
                  id="companyName"
                  className={inputStyle}
                  value={form.companyName}
                  onChange={(e) => change("companyName", e.target.value)}
                />
              </div>
            </>
          )}
          {source?.isJdg && (
            <div role="status" className="text-xs text-cyan-300">
              {!source.firstName || !source.lastName ? (
                "Rozpoznano JDG. Uzupełnij dane właściciela ręcznie."
              ) : form.firstName === source.firstName && form.lastName === source.lastName ? (
                "Rozpoznano JDG. Sprawdź imię i nazwisko przed zapisem."
              ) : (
                <>
                  Rozpoznano JDG.{" "}
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={() =>
                      setForm({ ...form, firstName: source.firstName!, lastName: source.lastName! })
                    }
                  >
                    Wstaw dane właściciela ({source.firstName} {source.lastName})
                  </button>
                </>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {contactFields.map(([field, label, type, autoComplete]) => (
              <div className="grid min-w-0 gap-1.5" key={field}>
                <Label htmlFor={field} className="text-zinc-300">
                  {label}
                </Label>
                <Input
                  id={field}
                  autoComplete={autoComplete}
                  type={type}
                  className={inputStyle}
                  value={form[field]}
                  onChange={(e) => change(field, e.target.value)}
                  required={!customer && (field === "firstName" || field === "lastName")}
                />
              </div>
            ))}
          </div>
          <AddressInputs value={form} onChange={change} />
          <DialogFooter>
            <DialogClose
              disabled={submitting}
              className="h-9 rounded-lg border border-zinc-700 px-4 text-sm text-zinc-300 hover:bg-zinc-800"
            >
              Anuluj
            </DialogClose>
            <Button
              type="submit"
              disabled={submitting || isFetchingNip}
              className="bg-cyan-600 hover:bg-cyan-500 text-white"
            >
              {submitting ? "Zapisywanie..." : customer ? "Zapisz zmiany" : "Zapisz klienta"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
