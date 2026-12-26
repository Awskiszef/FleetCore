"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Plus,
  Download,
  Trash2,
  CheckCircle2,
  Send,
  XCircle,
  Wrench,
  Package,
  Loader2,
} from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadAuthenticatedFile } from "@/lib/download-auth-file";
import { useAuth } from "@/contexts/AuthContext";

interface WarehousePart {
  id: string;
  name: string;
  oemNumber?: string | null;
  unitPrice: string | number;
  quantity: number;
}

interface EstimateItemRecord {
  id: string;
  name: string;
  type: "PART" | "LABOR";
  quantity: number;
  unitPrice: string | number;
  taxRate: string | number;
  totalGross: string | number;
}

interface EstimateRecord {
  id: string;
  status: string;
  validUntil?: string | null;
  notes?: string | null;
  totalNet: string | number;
  totalGross: string | number;
  createdAt: string;
  createdByUser?: { fullName?: string | null } | null;
  items?: EstimateItemRecord[];
}

interface DraftEstimateItem {
  name: string;
  type: "PART" | "LABOR";
  quantity: string;
  unitPrice: string;
  taxRate: string;
}

const createEmptyItem = (): DraftEstimateItem => ({
  name: "",
  type: "PART",
  quantity: "1",
  unitPrice: "",
  taxRate: "23",
});

const parseDecimalInput = (raw: string): number => {
  const normalized = raw.trim().replace(",", ".");
  if (!normalized) return NaN;
  return Number(normalized);
};

const roundMoney = (val: number): number =>
  Math.round((val + Number.EPSILON) * 100) / 100;

const ESTIMATE_STATUS_META: Record<string, { label: string; cls: string }> = {
  DRAFT: {
    label: "Szkic",
    cls: "bg-zinc-500/10 text-zinc-300 border-zinc-500/30",
  },
  SENT: {
    label: "Wysłano",
    cls: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  },
  ACCEPTED: {
    label: "Zaakceptowano",
    cls: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  },
  REJECTED: {
    label: "Odrzucono",
    cls: "bg-red-500/10 text-red-400 border-red-500/30",
  },
  EXPIRED: {
    label: "Wygasł",
    cls: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  },
};

const formatCurrency = (value: number | string) =>
  `${new Intl.NumberFormat("pl-PL", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0)} PLN`;

export default function EstimatesPage() {
  const params = useParams();
  const { user } = useAuth();
  const canManage =
    user?.role === "OWNER" ||
    user?.role === "ADMIN" ||
    user?.role === "RECEPTIONIST";
  const canDelete = user?.role === "OWNER" || user?.role === "ADMIN";

  const [estimates, setEstimates] = useState<EstimateRecord[]>([]);
  const [warehouseParts, setWarehouseParts] = useState<WarehousePart[]>([]);
  const [partsLoadError, setPartsLoadError] = useState<string | null>(null);
  const [partSearchQuery, setPartSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  // Form state
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validUntil, setValidUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<DraftEstimateItem[]>([createEmptyItem()]);

  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "/api";

  const fetchEstimates = async () => {
    try {
      const res = await fetch(`${baseUrl}/estimates/repair-order/${params.id}`);
      if (res.ok) {
        setEstimates(await res.json());
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchWarehouseParts = async (search?: string) => {
    setPartsLoadError(null);
    try {
      const allParts: WarehousePart[] = [];
      let page = 1;
      let totalPages = 1;

      do {
        const paramsObj = new URLSearchParams({
          page: String(page),
          limit: "100",
        });
        if (search?.trim()) {
          paramsObj.set("search", search.trim());
        }

        const res = await fetch(`${baseUrl}/parts?${paramsObj.toString()}`);
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          const msg = Array.isArray(err.message)
            ? err.message.join(", ")
            : err.message || `Błąd pobierania części z magazynu (HTTP ${res.status})`;
          throw new Error(msg);
        }

        const json = await res.json();
        const list = Array.isArray(json) ? json : json.data || [];
        allParts.push(...list);
        totalPages = Number(json?.totalPages || 1);
        page += 1;
      } while (page <= totalPages && page <= 10);

      setWarehouseParts(allParts);
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "Nie udało się pobrać listy części z magazynu.";
      setPartsLoadError(msg);
      toast.error(msg);
    }
  };

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const res = await fetch(`${baseUrl}/estimates/repair-order/${params.id}`);
        if (active && res.ok) {
          setEstimates(await res.json());
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (active) setIsLoading(false);
      }

      try {
        const allParts: WarehousePart[] = [];
        let page = 1;
        let totalPages = 1;

        do {
          const paramsObj = new URLSearchParams({
            page: String(page),
            limit: "100",
          });
          const res = await fetch(`${baseUrl}/parts?${paramsObj.toString()}`);
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            const msg = Array.isArray(err.message)
              ? err.message.join(", ")
              : err.message ||
                `Błąd pobierania części z magazynu (HTTP ${res.status})`;
            throw new Error(msg);
          }

          const json = await res.json();
          const list = Array.isArray(json) ? json : json.data || [];
          allParts.push(...list);
          totalPages = Number(json?.totalPages || 1);
          page += 1;
        } while (page <= totalPages && page <= 10);

        if (active) {
          setWarehouseParts(allParts);
          setPartsLoadError(null);
        }
      } catch (error) {
        if (!active) return;
        const msg =
          error instanceof Error
            ? error.message
            : "Nie udało się pobrać listy części z magazynu.";
        setPartsLoadError(msg);
        toast.error(msg);
      }
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, [params.id, baseUrl]);

  const filteredWarehouseParts = useMemo(() => {
    const q = partSearchQuery.trim().toLowerCase();
    if (!q) return warehouseParts;
    return warehouseParts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.oemNumber || "").toLowerCase().includes(q),
    );
  }, [warehouseParts, partSearchQuery]);

  const draftTotals = useMemo(() => {
    const perItem = items.map((item) => {
      const qty = parseInt(item.quantity, 10);
      const price = parseDecimalInput(
        item.unitPrice === "" ? "0" : item.unitPrice,
      );
      const vat = parseDecimalInput(item.taxRate === "" ? "0" : item.taxRate);

      if (
        !Number.isFinite(qty) ||
        qty < 1 ||
        !Number.isFinite(price) ||
        price < 0 ||
        !Number.isFinite(vat) ||
        vat < 0
      ) {
        return { net: 0, gross: 0 };
      }

      const net = roundMoney(qty * price);
      const gross = roundMoney(net * (1 + vat / 100));
      return { net, gross };
    });

    const totalNet = roundMoney(
      perItem.reduce((sum, item) => sum + item.net, 0),
    );
    const totalGross = roundMoney(
      perItem.reduce((sum, item) => sum + item.gross, 0),
    );

    return {
      perItem,
      totalNet,
      totalVat: roundMoney(totalGross - totalNet),
      totalGross,
    };
  }, [items]);

  const updateItem = (
    index: number,
    patch: Partial<DraftEstimateItem>,
  ) => {
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  };

  const handlePickPart = (index: number, partId: string) => {
    if (!partId) return;
    const part = warehouseParts.find((p) => p.id === partId);
    if (!part) return;

    const label = part.oemNumber ? `${part.name} (${part.oemNumber})` : part.name;
    updateItem(index, {
      type: "PART",
      name: label,
      unitPrice: Number(part.unitPrice || 0).toFixed(2),
    });
  };

  const handleDownloadPdf = async (id: string) => {
    try {
      toast.info("Pobieranie kosztorysu...", { id: "download-estimate" });
      await downloadAuthenticatedFile(
        `${baseUrl}/estimates/${id}/pdf`,
        `Kosztorys_${id.substring(0, 8).toUpperCase()}.pdf`,
      );
      toast.success("Kosztorys został pobrany.", { id: "download-estimate" });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Nie udało się pobrać kosztorysu.",
        { id: "download-estimate" },
      );
    }
  };

  const handleSaveEstimate = async () => {
    if (items.length === 0) {
      toast.error("Dodaj co najmniej jedną pozycję do kosztorysu.");
      return;
    }

    let isoValidUntil: string | undefined;
    if (validUntil.trim()) {
      const parsedDate = new Date(`${validUntil.trim()}T23:59:59`);
      if (Number.isNaN(parsedDate.getTime())) {
        toast.error("Podano nieprawidłową datę ważności kosztorysu.");
        return;
      }
      isoValidUntil = parsedDate.toISOString();
    }

    const validatedItems: {
      name: string;
      type: "PART" | "LABOR";
      quantity: number;
      unitPrice: number;
      taxRate: number;
    }[] = [];

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      const rowNo = i + 1;
      const trimmedName = row.name.trim();
      if (!trimmedName) {
        toast.error(`Podaj nazwę w pozycji #${rowNo}.`);
        return;
      }

      const qty = Number(row.quantity.trim());
      if (!Number.isInteger(qty) || qty < 1) {
        toast.error(
          `Ilość w pozycji #${rowNo} musi być liczbą całkowitą (min. 1).`,
        );
        return;
      }

      const price = parseDecimalInput(
        row.unitPrice.trim() === "" ? "0" : row.unitPrice,
      );
      if (!Number.isFinite(price) || price < 0) {
        toast.error(`Podaj prawidłową cenę netto w pozycji #${rowNo}.`);
        return;
      }

      const taxRate = parseDecimalInput(
        row.taxRate.trim() === "" ? "23" : row.taxRate,
      );
      if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
        toast.error(
          `Stawka VAT w pozycji #${rowNo} musi mieścić się w zakresie 0–100%.`,
        );
        return;
      }

      validatedItems.push({
        name: trimmedName,
        type: row.type,
        quantity: qty,
        unitPrice: roundMoney(price),
        taxRate: roundMoney(taxRate),
      });
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`${baseUrl}/estimates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repairOrderId: String(params.id),
          validUntil: isoValidUntil,
          notes: notes.trim() || undefined,
          items: validatedItems,
        }),
      });

      if (res.ok) {
        toast.success("Kosztorys został utworzony.");
        setIsAddDialogOpen(false);
        setValidUntil("");
        setNotes("");
        setItems([createEmptyItem()]);
        void fetchEstimates();
      } else {
        const err = await res.json().catch(() => ({}));
        const message = Array.isArray(err.message)
          ? err.message.join(", ")
          : err.message || "Błąd zapisu kosztorysu.";
        toast.error(message);
      }
    } catch {
      toast.error("Błąd połączenia z serwerem.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    try {
      const res = await fetch(`${baseUrl}/estimates/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        toast.success("Status kosztorysu zaktualizowany.");
        void fetchEstimates();
      } else {
        toast.error("Nie udało się zmienić statusu.");
      }
    } catch {
      toast.error("Błąd połączenia.");
    }
  };

  const handleApplyToOrder = async (id: string) => {
    if (
      !window.confirm(
        "Zaakceptować kosztorys i zastosować jego kwoty (koszt szacunkowy, końcowy i robocizna) do zlecenia?",
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`${baseUrl}/estimates/${id}/convert-to-order`, {
        method: "POST",
      });
      if (res.ok) {
        toast.success("Kosztorys zaakceptowany i zastosowany do zlecenia!");
        void fetchEstimates();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.message || "Nie udało się zastosować kosztorysu.");
      }
    } catch {
      toast.error("Błąd połączenia.");
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Czy na pewno usunąć ten kosztorys?")) return;
    try {
      const res = await fetch(`${baseUrl}/estimates/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast.success("Kosztorys usunięty.");
        void fetchEstimates();
      } else {
        toast.error("Nie udało się usunąć kosztorysu.");
      }
    } catch {
      toast.error("Błąd połączenia.");
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-5xl mx-auto w-full">
      <Link
        href={`/orders/${params.id}`}
        className="text-zinc-400 hover:text-white flex items-center gap-2 w-fit"
      >
        <ArrowLeft className="w-4 h-4" /> Wróć do zlecenia
      </Link>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-amber-400">
            Kosztorysy Zlecenia
          </h1>
          <p className="text-zinc-400 mt-1">
            Twórz wyceny, zarządzaj akceptacją i przenoś kwoty bezpośrednio do
            zlecenia.
          </p>
        </div>
        {canManage && (
          <Button
            onClick={() => setIsAddDialogOpen(true)}
            className="bg-amber-600 hover:bg-amber-500 text-white rounded-full"
          >
            <Plus className="w-4 h-4 mr-2" /> Nowy Kosztorys
          </Button>
        )}
      </div>

      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-100 sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-amber-400">
              Utwórz nowy kosztorys
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4 py-1 max-h-[62dvh] overflow-y-auto pr-1">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4 grid gap-1.5">
                <Label className="text-xs text-zinc-300">
                  Ważny do (opcjonalnie)
                </Label>
                <Input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="bg-zinc-900 border-zinc-800 h-10"
                />
              </div>
              <div className="sm:col-span-8 grid gap-1.5">
                <Label className="text-xs text-zinc-300">
                  Uwagi do kosztorysu
                </Label>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="np. Cena obejmuje części oryginalne oraz geometrię zawieszenia"
                  className="bg-zinc-900 border-zinc-800 h-10"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {(warehouseParts.length > 0 || partsLoadError) && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-zinc-900/40 border border-zinc-800/80 rounded-lg p-2.5">
                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <Package className="w-4 h-4 text-amber-400 shrink-0" />
                    {partsLoadError ? (
                      <span className="text-red-400">{partsLoadError}</span>
                    ) : (
                      <span>
                        Dostępnych części z magazynu: {warehouseParts.length}
                      </span>
                    )}
                  </div>
                  {partsLoadError ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void fetchWarehouseParts(partSearchQuery)}
                      className="h-7 text-xs border-zinc-700 text-zinc-200"
                    >
                      Ponów
                    </Button>
                  ) : (
                    <Input
                      value={partSearchQuery}
                      onChange={(e) => setPartSearchQuery(e.target.value)}
                      placeholder="Filtruj części z magazynu..."
                      className="bg-zinc-950 border-zinc-800 h-8 text-xs sm:max-w-[240px]"
                    />
                  )}
                </div>
              )}
              {items.map((item, index) => {
                const itemSum = draftTotals.perItem[index] || {
                  net: 0,
                  gross: 0,
                };
                return (
                  <div
                    key={index}
                    className="flex flex-col gap-3 bg-zinc-900/60 p-4 rounded-xl border border-zinc-800"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-xs font-semibold uppercase tracking-wider text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-full">
                          Pozycja #{index + 1}
                        </span>
                        {warehouseParts.length > 0 && (
                          <div className="flex items-center gap-1.5">
                            <Package className="w-3.5 h-3.5 text-zinc-500" />
                            <select
                              value=""
                              onChange={(e) =>
                                handlePickPart(index, e.target.value)
                              }
                              className="h-7 w-full sm:w-auto sm:max-w-[230px] rounded-md border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-300 focus:outline-none focus:ring-1 focus:ring-amber-500"
                            >
                              <option value="">
                                Wstaw część z magazynu...
                              </option>
                              {filteredWarehouseParts.map((part) => (
                                <option key={part.id} value={part.id}>
                                  {part.name}
                                  {part.oemNumber
                                    ? ` (${part.oemNumber})`
                                    : ""}{" "}
                                  — {formatCurrency(part.unitPrice)}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs text-zinc-400">
                          Wartość:{" "}
                          <strong className="text-zinc-100">
                            {formatCurrency(itemSum.gross)}
                          </strong>{" "}
                          <span className="text-zinc-500">
                            (netto {formatCurrency(itemSum.net)})
                          </span>
                        </span>
                        <Button
                          type="button"
                          title={
                            items.length === 1
                              ? "Kosztorys musi mieć co najmniej jedną pozycję"
                              : "Usuń pozycję"
                          }
                          disabled={items.length === 1}
                          onClick={() =>
                            setItems((prev) =>
                              prev.filter((_, i) => i !== index),
                            )
                          }
                          className="bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/20 h-8 w-8 p-0 disabled:opacity-30"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-8 grid gap-1.5">
                        <Label className="text-xs text-zinc-300">
                          Nazwa części lub usługi *
                        </Label>
                        <Input
                          placeholder="np. Wymiana klocków hamulcowych przód"
                          value={item.name}
                          onChange={(e) =>
                            updateItem(index, { name: e.target.value })
                          }
                          className="bg-zinc-950 border-zinc-800 h-10"
                        />
                      </div>
                      <div className="sm:col-span-4 grid gap-1.5">
                        <Label className="text-xs text-zinc-300">
                          Typ pozycji
                        </Label>
                        <select
                          value={item.type}
                          onChange={(e) =>
                            updateItem(index, {
                              type: e.target.value as "PART" | "LABOR",
                            })
                          }
                          className="flex h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        >
                          <option value="PART">Część zamienna</option>
                          <option value="LABOR">Robocizna / Usługa</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="grid gap-1.5">
                        <Label className="text-xs text-zinc-300">
                          Ilość (szt. / rbh)
                        </Label>
                        <Input
                          type="number"
                          min={1}
                          step={1}
                          inputMode="numeric"
                          placeholder="1"
                          value={item.quantity}
                          onChange={(e) =>
                            updateItem(index, { quantity: e.target.value })
                          }
                          className="bg-zinc-950 border-zinc-800 h-10"
                        />
                      </div>

                      <div className="grid gap-1.5">
                        <Label className="text-xs text-zinc-300">
                          Cena jedn. netto (PLN)
                        </Label>
                        <Input
                          type="text"
                          inputMode="decimal"
                          placeholder="0.00"
                          value={item.unitPrice}
                          onChange={(e) =>
                            updateItem(index, { unitPrice: e.target.value })
                          }
                          className="bg-zinc-950 border-zinc-800 h-10"
                        />
                      </div>

                      <div className="grid gap-1.5">
                        <Label className="text-xs text-zinc-300">
                          Stawka VAT (%)
                        </Label>
                        <select
                          value={item.taxRate}
                          onChange={(e) =>
                            updateItem(index, { taxRate: e.target.value })
                          }
                          className="flex h-10 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        >
                          <option value="23">23% (standardowa)</option>
                          <option value="8">8% (obniżona)</option>
                          <option value="5">5%</option>
                          <option value="0">0% / zw.</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <Button
              type="button"
              onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
              className="border border-dashed border-amber-500/50 text-amber-400 bg-amber-500/5 hover:bg-amber-500/15 h-10"
            >
              <Plus className="w-4 h-4 mr-2" /> Dodaj kolejną pozycję
            </Button>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-zinc-900/90 border border-zinc-800 px-4 py-3">
              <div className="text-xs text-zinc-400 space-x-4">
                <span>
                  Suma netto:{" "}
                  <strong className="text-zinc-200">
                    {formatCurrency(draftTotals.totalNet)}
                  </strong>
                </span>
                <span>
                  VAT:{" "}
                  <strong className="text-zinc-200">
                    {formatCurrency(draftTotals.totalVat)}
                  </strong>
                </span>
              </div>
              <div className="text-sm font-bold text-amber-400">
                Razem brutto: {formatCurrency(draftTotals.totalGross)}
              </div>
            </div>
          </div>

          <DialogFooter className="-mx-6 -mb-6 p-4 bg-zinc-900/60 border-zinc-800">
            <DialogClose className="border border-zinc-700 bg-transparent text-zinc-300 hover:bg-zinc-800 px-4 py-2 rounded-lg text-sm cursor-pointer">
              Anuluj
            </DialogClose>
            <Button
              type="button"
              onClick={handleSaveEstimate}
              disabled={isSubmitting}
              className="bg-amber-600 hover:bg-amber-500 text-white px-6"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Zapisywanie...
                </>
              ) : (
                "Zapisz Kosztorys"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 gap-4">
        {isLoading ? (
          <div className="text-center py-10 text-zinc-500 animate-pulse">
            Ładowanie kosztorysów...
          </div>
        ) : estimates.length === 0 ? (
          <div className="text-center py-10 text-zinc-500 bg-zinc-900/30 rounded-xl border border-zinc-800/30">
            Brak kosztorysów dla tego zlecenia.
          </div>
        ) : (
          estimates.map((est) => {
            const meta =
              ESTIMATE_STATUS_META[est.status] || ESTIMATE_STATUS_META.DRAFT;
            return (
              <GlassCard
                key={est.id}
                className="flex flex-col gap-4 border-l-4 border-l-amber-500"
              >
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-mono text-zinc-300 text-sm">
                        #{est.id.substring(0, 8).toUpperCase()}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs border ${meta.cls}`}
                      >
                        {meta.label}
                      </span>
                      {est.validUntil && (
                        <span className="text-xs text-zinc-400">
                          Ważny do:{" "}
                          {new Date(est.validUntil).toLocaleDateString("pl-PL")}
                        </span>
                      )}
                    </div>
                    <div className="text-2xl font-bold text-white mt-1">
                      {formatCurrency(est.totalGross)}{" "}
                      <span className="text-sm font-normal text-zinc-500">
                        brutto (netto: {formatCurrency(est.totalNet)})
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500 mt-1">
                      Utworzono:{" "}
                      {new Date(est.createdAt).toLocaleString("pl-PL")}
                      {est.createdByUser?.fullName
                        ? ` • ${est.createdByUser.fullName}`
                        : ""}
                    </div>
                    {est.notes && (
                      <div className="text-xs text-zinc-400 mt-1 italic">
                        Uwagi: {est.notes}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => handleDownloadPdf(est.id)}
                      className="bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 border border-amber-500/20 rounded-full text-xs h-9"
                    >
                      <Download className="w-3.5 h-3.5 mr-1.5" /> PDF
                    </Button>
                    {canManage && est.status === "DRAFT" && (
                      <Button
                        onClick={() => handleStatusChange(est.id, "SENT")}
                        className="bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 border border-blue-500/20 rounded-full text-xs h-9"
                      >
                        <Send className="w-3.5 h-3.5 mr-1.5" /> Wyślij
                      </Button>
                    )}
                    {canManage && est.status !== "ACCEPTED" && (
                      <Button
                        onClick={() => handleApplyToOrder(est.id)}
                        className="bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20 rounded-full text-xs h-9"
                      >
                        <Wrench className="w-3.5 h-3.5 mr-1.5" /> Zastosuj do
                        zlecenia
                      </Button>
                    )}
                    {canManage && est.status === "SENT" && (
                      <Button
                        onClick={() => handleStatusChange(est.id, "REJECTED")}
                        className="bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/20 rounded-full text-xs h-9"
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1.5" /> Odrzuć
                      </Button>
                    )}
                    {est.status === "ACCEPTED" && (
                      <span className="inline-flex items-center text-xs text-emerald-400 px-2">
                        <CheckCircle2 className="w-4 h-4 mr-1" /> Aktywny w
                        zleceniu
                      </span>
                    )}
                    {canDelete && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => handleDelete(est.id)}
                        className="h-9 w-9 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-full"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                </div>

                {Array.isArray(est.items) && est.items.length > 0 && (
                  <div className="overflow-x-auto border-t border-zinc-800/70 pt-3">
                    <table className="w-full text-xs text-left">
                      <thead className="text-zinc-500 border-b border-zinc-800/70">
                        <tr>
                          <th className="py-1.5 pr-3 font-medium">Pozycja</th>
                          <th className="py-1.5 px-2 font-medium">Typ</th>
                          <th className="py-1.5 px-2 font-medium text-right">
                            Ilość
                          </th>
                          <th className="py-1.5 px-2 font-medium text-right">
                            Cena netto
                          </th>
                          <th className="py-1.5 px-2 font-medium text-right">
                            VAT
                          </th>
                          <th className="py-1.5 pl-2 font-medium text-right">
                            Brutto
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/40 text-zinc-300">
                        {est.items.map((it: EstimateItemRecord) => (
                          <tr key={it.id}>
                            <td className="py-2 pr-3 font-medium text-zinc-100">
                              {it.name}
                            </td>
                            <td className="py-2 px-2 text-zinc-400">
                              {it.type === "LABOR" ? "Robocizna" : "Część"}
                            </td>
                            <td className="py-2 px-2 text-right">
                              {it.quantity}
                            </td>
                            <td className="py-2 px-2 text-right">
                              {formatCurrency(it.unitPrice)}
                            </td>
                            <td className="py-2 px-2 text-right text-zinc-400">
                              {Number(it.taxRate).toFixed(0)}%
                            </td>
                            <td className="py-2 pl-2 text-right font-semibold text-zinc-100">
                              {formatCurrency(it.totalGross)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </GlassCard>
            );
          })
        )}
      </div>
    </div>
  );
}
