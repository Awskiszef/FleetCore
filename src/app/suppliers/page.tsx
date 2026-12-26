"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import {
  Truck,
  Plus,
  Search,
  Edit,
  Trash2,
  Loader2,
  SearchCode,
  Mail,
  Phone,
  MapPin,
} from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { PaginationControls } from "@/components/ui/pagination-controls";
import { apiClient } from "@/lib/api-client";
import { AddressInputs, addressValues, clearLookupAddress } from "@/components/AddressInputs";
import { useNipLookup } from "@/lib/use-nip-lookup";
import { Supplier } from "@/types/models";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";

const EMPTY_FORM = {
  name: "",
  nip: "",
  contactName: "",
  email: "",
  phone: "",
  ...addressValues(),
  notes: "",
};

export default function SuppliersPage() {
  const { user } = useAuth();
  const canManage = user?.role === "OWNER" || user?.role === "ADMIN";

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { lookup, cancelLookup, isFetchingNip, source } = useNipLookup();

  const fetchSuppliers = async () => {
    try {
      const page = Number(searchParams.get("page")) || 1;
      const search = searchParams.get("search") || "";
      const result = await apiClient.getSuppliers({ page, limit: 20, search });
      setSuppliers(result.data);
      setPagination({
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      });
    } catch {
      toast.error("Nie udało się pobrać listy dostawców.");
      setSuppliers([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const page = Number(searchParams.get("page")) || 1;
        const search = searchParams.get("search") || "";
        const result = await apiClient.getSuppliers({ page, limit: 20, search });
        if (!active) return;
        setSuppliers(result.data);
        setPagination({
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
        });
      } catch {
        if (!active) return;
        toast.error("Nie udało się pobrać listy dostawców.");
        setSuppliers([]);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [searchParams]);

  const handleSearchChange = (val: string) => {
    setSearchTerm(val);
    const params = new URLSearchParams(searchParams);
    if (val) params.set("search", val);
    else params.delete("search");
    params.set("page", "1");
    router.replace(`${pathname}?${params.toString()}`);
  };

  const handlePageChange = (newPage: number) => {
    const params = new URLSearchParams(searchParams);
    params.set("page", newPage.toString());
    router.replace(`${pathname}?${params.toString()}`);
  };

  const openCreateDialog = () => {
    cancelLookup();
    setEditingSupplier(null);
    setFormData(EMPTY_FORM);
    setIsDialogOpen(true);
  };

  const openEditDialog = (supplier: Supplier) => {
    cancelLookup();
    setEditingSupplier(supplier);
    setFormData({
      name: supplier.name || "",
      nip: supplier.nip || "",
      contactName: supplier.contactName || "",
      email: supplier.email || "",
      phone: supplier.phone || "",
      ...addressValues(supplier),
      notes: supplier.notes || "",
    });
    setIsDialogOpen(true);
  };

  const handleFetchNip = () => lookup(formData.nip, (data, nip) => {
    const owner = data.isJdg && data.firstName && data.lastName
      ? [data.firstName, data.lastName].join(" ")
      : "";
    setFormData((prev) => ({
      ...prev,
      nip,
      name: data.name,
      contactName: prev.contactName || owner,
      ...(data.address ? addressValues(data) : {}),
    }));
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Nazwa dostawcy jest wymagana.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: formData.name.trim(),
        nip: formData.nip.trim() || undefined,
        contactName: formData.contactName.trim() || undefined,
        email: formData.email.trim() || undefined,
        phone: formData.phone.trim() || undefined,
        ...addressValues(formData),
        notes: formData.notes.trim() || undefined,
      };
      const base = process.env.NEXT_PUBLIC_API_URL || "/api";
      const res = await fetch(
        editingSupplier
          ? `${base}/suppliers/${editingSupplier.id}`
          : `${base}/suppliers`,
        {
          method: editingSupplier ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (res.ok) {
        toast.success(
          editingSupplier
            ? "Dane dostawcy zostały zaktualizowane."
            : "Dodano nowego dostawcę.",
        );
        setIsDialogOpen(false);
        await fetchSuppliers();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(
          Array.isArray(err.message)
            ? err.message.join(", ")
            : err.message || "Błąd zapisu dostawcy.",
        );
      }
    } catch {
      toast.error("Błąd połączenia z serwerem.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (supplier: Supplier) => {
    if (!window.confirm(`Czy na pewno chcesz usunąć dostawcę „${supplier.name}”?`)) {
      return;
    }
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "/api"}/suppliers/${supplier.id}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        toast.success("Dostawca został usunięty.");
        await fetchSuppliers();
      } else {
        toast.error("Nie udało się usunąć dostawcy.");
      }
    } catch {
      toast.error("Błąd połączenia.");
    }
  };

  return (
    <div className="flex flex-col gap-8 max-w-7xl mx-auto w-full animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-orange-400 to-amber-500 flex items-center gap-3">
            <Truck className="h-8 w-8 text-orange-400" />
            Dostawcy
          </h1>
          <p className="text-zinc-400 mt-2">
            Baza hurtowni i dostawców części samochodowych.
          </p>
        </div>
        {canManage && (
          <Button
            onClick={openCreateDialog}
            className="bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-400 hover:to-amber-500 text-white font-medium rounded-full px-6"
          >
            <Plus className="mr-2 h-4 w-4" /> Nowy Dostawca
          </Button>
        )}
      </div>

      <GlassCard className="flex flex-col gap-6 border-white/5">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400" />
          <Input
            value={searchTerm}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Szukaj po nazwie, NIP lub osobie kontaktowej..."
            className="pl-10 bg-zinc-900/50 border-zinc-800 text-zinc-100 rounded-xl"
          />
        </div>

        <div className="overflow-x-auto rounded-xl border border-zinc-800/50">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-zinc-900/80 text-zinc-400 uppercase tracking-wider text-xs font-semibold">
              <tr>
                <th className="px-6 py-4">Dostawca</th>
                <th className="px-6 py-4">Osoba kontaktowa</th>
                <th className="px-6 py-4">Kontakt</th>
                <th className="px-6 py-4">Adres</th>
                {canManage && <th className="px-6 py-4 text-right">Akcje</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/50">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={canManage ? 5 : 4}
                    className="px-6 py-10 text-center text-zinc-500"
                  >
                    Ładowanie dostawców...
                  </td>
                </tr>
              ) : suppliers.length === 0 ? (
                <tr>
                  <td
                    colSpan={canManage ? 5 : 4}
                    className="px-6 py-10 text-center text-zinc-500"
                  >
                    Brak dostawców w bazie.
                  </td>
                </tr>
              ) : (
                suppliers.map((s) => (
                  <tr
                    key={s.id}
                    className="hover:bg-zinc-900/40 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <div className="font-semibold text-zinc-100">{s.name}</div>
                      {s.nip && (
                        <div className="text-xs font-mono text-zinc-500 mt-0.5">
                          NIP: {s.nip}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-zinc-300">
                      {s.contactName || "—"}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col gap-1 text-xs text-zinc-400">
                        {s.phone && (
                          <span className="flex items-center gap-1.5">
                            <Phone className="h-3.5 w-3.5 text-zinc-500" />
                            {s.phone}
                          </span>
                        )}
                        {s.email && (
                          <span className="flex items-center gap-1.5">
                            <Mail className="h-3.5 w-3.5 text-zinc-500" />
                            {s.email}
                          </span>
                        )}
                        {!s.phone && !s.email && "—"}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-zinc-400 max-w-xs truncate">
                      {s.address ? (
                        <span className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                          {s.address}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    {canManage && (
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => openEditDialog(s)}
                            className="h-8 w-8 text-zinc-400 hover:text-amber-400 hover:bg-amber-500/10"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleDelete(s)}
                            className="h-8 w-8 text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <PaginationControls
          page={pagination.page}
          totalPages={pagination.totalPages}
          onPageChange={handlePageChange}
        />
      </GlassCard>

      <Dialog open={isDialogOpen} onOpenChange={(open) => { cancelLookup(); setIsDialogOpen(open); }}>
        <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-100 sm:max-w-[600px] max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl text-amber-400">
              {editingSupplier ? "Edytuj dostawcę" : "Nowy dostawca"}
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              Uzupełnij dane hurtowni lub pobierz je automatycznie po numerze NIP.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label>NIP</Label>
              <div className="flex gap-2">
                <Input
                  value={formData.nip}
                  onChange={(e) => {
                    cancelLookup();
                    const owner = [source?.firstName, source?.lastName].filter(Boolean).join(" ");
                    setFormData({
                      ...formData,
                      ...clearLookupAddress(formData, source),
                      name: formData.name === source?.name ? "" : formData.name,
                      contactName: formData.contactName === owner ? "" : formData.contactName,
                      nip: e.target.value,
                    });
                  }}
                  placeholder="np. 5261040567"
                  className="bg-zinc-900 border-zinc-800 flex-1 min-w-0"
                />
                <Button
                  type="button"
                  onClick={handleFetchNip}
                  disabled={isFetchingNip}
                  className="bg-zinc-800 hover:bg-zinc-700 text-amber-400 border border-amber-500/30 whitespace-nowrap shrink-0"
                >
                  {isFetchingNip ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <SearchCode className="h-4 w-4 mr-1.5" />
                  )}
                  Pobierz GUS
                </Button>
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Nazwa firmy *</Label>
              <Input
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                className="bg-zinc-900 border-zinc-800"
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Osoba kontaktowa</Label>
                <Input
                  value={formData.contactName}
                  onChange={(e) =>
                    setFormData({ ...formData, contactName: e.target.value })
                  }
                  className="bg-zinc-900 border-zinc-800"
                />
              </div>
              <div className="grid gap-2">
                <Label>Telefon</Label>
                <Input
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                  className="bg-zinc-900 border-zinc-800"
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>E-mail</Label>
              <Input
                type="email"
                value={formData.email}
                onChange={(e) =>
                  setFormData({ ...formData, email: e.target.value })
                }
                className="bg-zinc-900 border-zinc-800"
              />
            </div>
            <AddressInputs
              value={formData}
              onChange={(field, value) => setFormData((prev) => ({ ...prev, [field]: value }))}
            />
            <div className="grid gap-2">
              <Label>Notatki</Label>
              <textarea
                value={formData.notes}
                onChange={(e) =>
                  setFormData({ ...formData, notes: e.target.value })
                }
                rows={2}
                className="bg-zinc-900 border border-zinc-800 rounded-md p-2.5 text-sm text-zinc-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
            <DialogFooter>
              <DialogClose className="inline-flex h-9 items-center justify-center rounded-lg border border-zinc-700 px-4 text-sm text-zinc-300 hover:bg-zinc-800">
                Anuluj
              </DialogClose>
              <Button
                type="submit"
                disabled={isSubmitting || isFetchingNip}
                className="bg-amber-600 hover:bg-amber-500 text-white"
              >
                {isSubmitting ? "Zapisywanie..." : "Zapisz dostawcę"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
