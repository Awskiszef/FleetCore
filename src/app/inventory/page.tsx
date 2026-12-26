"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Search,
  Plus,
  Trash2,
  PackagePlus,
  PackageMinus,
  AlertTriangle,
  History,
  Boxes,
  Edit,
} from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { PaginationControls } from "@/components/ui/pagination-controls";
import { apiClient } from "@/lib/api-client";
import { InventoryTransaction, Part, Supplier } from "@/types/models";

const TX_LABELS: Record<string, { label: string; cls: string }> = {
  IN: {
    label: "Przyjęcie",
    cls: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  },
  OUT: {
    label: "Wydanie",
    cls: "bg-red-500/10 text-red-400 border-red-500/30",
  },
  RESERVE: {
    label: "Rezerwacja",
    cls: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  },
  UNRESERVE: {
    label: "Zwolnienie",
    cls: "bg-sky-500/10 text-sky-400 border-sky-500/30",
  },
};

export default function InventoryPage() {
  const { user } = useAuth();
  const canManage = user?.role === "OWNER" || user?.role === "ADMIN";

  const [activeTab, setActiveTab] = useState<"stock" | "history">("stock");
  const [parts, setParts] = useState<Part[]>([]);
  const [lowStockParts, setLowStockParts] = useState<Part[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    totalPages: 1,
  });
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Transactions tab state
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [txPage, setTxPage] = useState(1);
  const [txTotalPages, setTxTotalPages] = useState(1);
  const [txTypeFilter, setTxTypeFilter] = useState("");
  const [isTxLoading, setIsTxLoading] = useState(false);

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");

  // Add/Edit Part Dialog
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [editingPart, setEditingPart] = useState<Part | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    oemNumber: "",
    aftermarketNumber: "",
    manufacturer: "",
    supplierId: "",
    unitPrice: "",
    quantity: "0",
    minQuantity: "0",
    barcode: "",
    shelfLocation: "",
  });

  // Stock Movement Dialog
  const [movementPart, setMovementPart] = useState<Part | null>(null);
  const [movementType, setMovementType] = useState<"IN" | "OUT">("IN");
  const [movementQty, setMovementQty] = useState("1");
  const [movementNotes, setMovementNotes] = useState("");
  const [isMoving, setIsMoving] = useState(false);

  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "/api";

  const fetchParts = async () => {
    try {
      const page = Number(searchParams.get("page")) || 1;
      const search = searchParams.get("search") || "";
      const [partsRes, suppRes, lowRes] = await Promise.all([
        apiClient.getParts({ page, limit: 20, search }),
        apiClient.getSuppliers({ limit: 100 }),
        fetch(`${baseUrl}/parts/low-stock`),
      ]);
      setParts(partsRes.data);
      setPagination({
        page: partsRes.page,
        limit: partsRes.limit,
        totalPages: partsRes.totalPages,
      });
      setSuppliers(suppRes.data);
      if (lowRes.ok) {
        setLowStockParts(await lowRes.json());
      }
    } catch {
      toast.error("Nie udało się pobrać danych magazynu.");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchTransactions = async () => {
    setIsTxLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(txPage),
        limit: "20",
      });
      if (txTypeFilter) params.set("type", txTypeFilter);
      const res = await fetch(`${baseUrl}/parts/transactions?${params.toString()}`);
      if (res.ok) {
        const payload = await res.json();
        setTransactions(payload.data || []);
        setTxTotalPages(payload.totalPages || 1);
      }
    } catch {
      toast.error("Nie udało się pobrać historii ruchów.");
    } finally {
      setIsTxLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const loadParts = async () => {
      try {
        const page = Number(searchParams.get("page")) || 1;
        const search = searchParams.get("search") || "";
        const [partsRes, suppRes, lowRes] = await Promise.all([
          apiClient.getParts({ page, limit: 20, search }),
          apiClient.getSuppliers({ limit: 100 }),
          fetch(`${baseUrl}/parts/low-stock`),
        ]);
        if (!active) return;
        setParts(partsRes.data);
        setPagination({
          page: partsRes.page,
          limit: partsRes.limit,
          totalPages: partsRes.totalPages,
        });
        setSuppliers(suppRes.data);
        if (lowRes.ok) {
          setLowStockParts(await lowRes.json());
        }
      } catch {
        if (active) {
          toast.error("Nie udało się pobrać danych magazynu.");
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void loadParts();
    return () => {
      active = false;
    };
  }, [searchParams, baseUrl]);

  useEffect(() => {
    if (activeTab !== "history") return;
    let active = true;
    const loadTransactions = async () => {
      await Promise.resolve();
      if (!active) return;
      setIsTxLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(txPage),
          limit: "20",
        });
        if (txTypeFilter) params.set("type", txTypeFilter);
        const res = await fetch(`${baseUrl}/parts/transactions?${params.toString()}`);
        if (!active) return;
        if (res.ok) {
          const payload = await res.json();
          setTransactions(payload.data || []);
          setTxTotalPages(payload.totalPages || 1);
        }
      } catch {
        if (active) {
          toast.error("Nie udało się pobrać historii ruchów.");
        }
      } finally {
        if (active) setIsTxLoading(false);
      }
    };
    void loadTransactions();
    return () => {
      active = false;
    };
  }, [activeTab, txPage, txTypeFilter, baseUrl]);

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

  const openAddDialog = () => {
    setEditingPart(null);
    setFormData({
      name: "",
      oemNumber: "",
      aftermarketNumber: "",
      manufacturer: "",
      supplierId: "",
      unitPrice: "",
      quantity: "0",
      minQuantity: "0",
      barcode: "",
      shelfLocation: "",
    });
    setIsAddDialogOpen(true);
  };

  const openEditDialog = (part: Part) => {
    setEditingPart(part);
    setFormData({
      name: part.name || "",
      oemNumber: part.oemNumber || "",
      aftermarketNumber: part.aftermarketNumber || "",
      manufacturer: part.manufacturer || "",
      supplierId: part.supplierId || "",
      unitPrice: String(part.unitPrice ?? ""),
      quantity: String(part.quantity ?? 0),
      minQuantity: String(part.minQuantity ?? 0),
      barcode: part.barcode || "",
      shelfLocation: part.shelfLocation || "",
    });
    setIsAddDialogOpen(true);
  };

  const handleSavePart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.unitPrice) {
      toast.error("Wypełnij wymagane pola (Nazwa, Cena jednostkowa).");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: formData.name,
        oemNumber: formData.oemNumber || undefined,
        aftermarketNumber: formData.aftermarketNumber || undefined,
        manufacturer: formData.manufacturer || undefined,
        supplierId: formData.supplierId || undefined,
        unitPrice: parseFloat(formData.unitPrice),
        quantity: parseInt(formData.quantity, 10) || 0,
        minQuantity: parseInt(formData.minQuantity, 10) || 0,
        barcode: formData.barcode || undefined,
        shelfLocation: formData.shelfLocation || undefined,
      };
      const res = await fetch(
        editingPart ? `${baseUrl}/parts/${editingPart.id}` : `${baseUrl}/parts`,
        {
          method: editingPart ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      if (res.ok) {
        toast.success(
          editingPart
            ? "Dane części zaktualizowane."
            : "Część została dodana do magazynu.",
        );
        setIsAddDialogOpen(false);
        await fetchParts();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.message || "Błąd zapisu części.");
      }
    } catch {
      toast.error("Błąd serwera.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openMovementDialog = (part: Part, type: "IN" | "OUT") => {
    setMovementPart(part);
    setMovementType(type);
    setMovementQty("1");
    setMovementNotes("");
  };

  const handleStockMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementPart) return;
    setIsMoving(true);
    try {
      const res = await fetch(
        `${baseUrl}/parts/${movementPart.id}/stock-movement`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: movementType,
            quantity: parseInt(movementQty, 10),
            notes: movementNotes.trim() || undefined,
          }),
        },
      );
      if (res.ok) {
        toast.success(
          movementType === "IN"
            ? `Przyjęto +${movementQty} szt. na magazyn.`
            : `Wydano -${movementQty} szt. z magazynu.`,
        );
        setMovementPart(null);
        await fetchParts();
        if (activeTab === "history") await fetchTransactions();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.message || "Błąd operacji magazynowej.");
      }
    } catch {
      toast.error("Błąd połączenia.");
    } finally {
      setIsMoving(false);
    }
  };

  const handleDeletePart = async (id: string) => {
    if (!window.confirm("Czy na pewno chcesz usunąć tę część z systemu?")) return;
    try {
      const res = await fetch(`${baseUrl}/parts/${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Część została usunięta.");
        await fetchParts();
      } else {
        toast.error("Nie udało się usunąć części.");
      }
    } catch {
      toast.error("Błąd serwera.");
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto w-full animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-amber-400 to-orange-500 flex items-center gap-3">
            <Boxes className="h-8 w-8 text-amber-400" />
            Magazyn Części
          </h1>
          <p className="text-zinc-400 mt-1">
            Stany magazynowe, rezerwacje, alerty progów minimalnych oraz historia ruchów.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/suppliers"
            className="px-4 py-2 rounded-full border border-zinc-700 text-sm text-zinc-300 hover:bg-zinc-800 transition-colors"
          >
            Dostawcy
          </Link>
          {canManage && (
            <Button
              onClick={openAddDialog}
              className="bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white rounded-full px-6"
            >
              <Plus className="mr-2 h-4 w-4" /> Nowa Część
            </Button>
          )}
        </div>
      </div>

      {lowStockParts.length > 0 && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-semibold text-red-300">
              Niski stan magazynowy ({lowStockParts.length} poz.)
            </div>
            <div className="text-red-200/80 mt-0.5">
              {lowStockParts
                .slice(0, 5)
                .map(
                  (p) =>
                    `${p.name} (dost.: ${p.quantity - p.reservedQuantity}/${p.minQuantity})`,
                )
                .join(", ")}
              {lowStockParts.length > 5 ? "…" : ""}
            </div>
          </div>
        </div>
      )}

      <div className="flex gap-2 border-b border-zinc-800 overflow-x-auto whitespace-nowrap">
        <button
          onClick={() => setActiveTab("stock")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === "stock"
              ? "border-amber-400 text-amber-400"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Boxes className="h-4 w-4" /> Stany magazynowe
        </button>
        <button
          onClick={() => setActiveTab("history")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === "history"
              ? "border-amber-400 text-amber-400"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <History className="h-4 w-4" /> Historia ruchów
        </button>
      </div>

      {activeTab === "stock" ? (
        <GlassCard className="flex flex-col gap-6 border-white/5">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400" />
            <Input
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Szukaj po nazwie, numerze OEM lub kodzie kreskowym..."
              className="pl-10 bg-zinc-900/50 border-zinc-800 rounded-xl"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-zinc-800/50">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-zinc-900/80 text-zinc-400 uppercase text-xs font-semibold">
                <tr>
                  <th className="px-5 py-3.5">Część</th>
                  <th className="px-5 py-3.5">Dostawca / Lokalizacja</th>
                  <th className="px-5 py-3.5 text-right">Cena netto</th>
                  <th className="px-5 py-3.5 text-center">Stan (dost. / rez.)</th>
                  {canManage && (
                    <th className="px-5 py-3.5 text-right">Akcje</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={canManage ? 5 : 4}
                      className="px-5 py-10 text-center text-zinc-500"
                    >
                      Ładowanie magazynu...
                    </td>
                  </tr>
                ) : parts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canManage ? 5 : 4}
                      className="px-5 py-10 text-center text-zinc-500"
                    >
                      Brak części w magazynie.
                    </td>
                  </tr>
                ) : (
                  parts.map((part) => {
                    const available = part.quantity - part.reservedQuantity;
                    const isLow =
                      available <= part.minQuantity &&
                      (part.minQuantity > 0 || part.quantity <= 0);
                    return (
                      <tr
                        key={part.id}
                        className="hover:bg-zinc-900/40 transition-colors"
                      >
                        <td className="px-5 py-4">
                          <div className="font-semibold text-zinc-100 flex items-center gap-2">
                            {part.name}
                            {isLow && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-400 border border-red-500/30">
                                Niski stan
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-zinc-500 mt-0.5 font-mono">
                            {[
                              part.oemNumber && `OEM: ${part.oemNumber}`,
                              part.manufacturer,
                              part.barcode && `#${part.barcode}`,
                            ]
                              .filter(Boolean)
                              .join(" • ") || "—"}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-xs text-zinc-400">
                          <div>{part.supplier?.name || "—"}</div>
                          {part.shelfLocation && (
                            <div className="text-zinc-500">
                              Regał: {part.shelfLocation}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right font-medium text-zinc-200">
                          {new Intl.NumberFormat("pl-PL", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          }).format(Number(part.unitPrice) || 0)}{" "}
                          PLN
                        </td>
                        <td className="px-5 py-4 text-center">
                          <span
                            className={`font-bold ${
                              isLow ? "text-red-400" : "text-emerald-400"
                            }`}
                          >
                            {available}
                          </span>
                          <span className="text-zinc-500 text-xs ml-1.5">
                            ({part.quantity} ogółem / {part.reservedQuantity} rez.)
                          </span>
                        </td>
                        {canManage && (
                          <td className="px-5 py-4 text-right">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => openMovementDialog(part, "IN")}
                                title="Przyjęcie na magazyn (+)"
                                className="h-8 w-8 text-emerald-400 hover:bg-emerald-500/10"
                              >
                                <PackagePlus className="h-4 w-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => openMovementDialog(part, "OUT")}
                                title="Wydanie z magazynu (-)"
                                className="h-8 w-8 text-amber-400 hover:bg-amber-500/10"
                              >
                                <PackageMinus className="h-4 w-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => openEditDialog(part)}
                                title="Edytuj część"
                                className="h-8 w-8 text-zinc-400 hover:text-cyan-400 hover:bg-cyan-500/10"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => handleDeletePart(part.id)}
                                title="Usuń część"
                                className="h-8 w-8 text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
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
      ) : (
        <GlassCard className="flex flex-col gap-5 border-white/5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <select
              value={txTypeFilter}
              onChange={(e) => {
                setTxTypeFilter(e.target.value);
                setTxPage(1);
              }}
              className="h-9 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-200"
            >
              <option value="">Wszystkie typy ruchów</option>
              <option value="IN">Przyjęcia (IN)</option>
              <option value="OUT">Wydania (OUT)</option>
              <option value="RESERVE">Rezerwacje (RESERVE)</option>
              <option value="UNRESERVE">Zwolnienia (UNRESERVE)</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-zinc-800/50">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-zinc-900/80 text-zinc-400 uppercase text-xs font-semibold">
                <tr>
                  <th className="px-5 py-3.5">Data</th>
                  <th className="px-5 py-3.5">Część</th>
                  <th className="px-5 py-3.5">Operacja</th>
                  <th className="px-5 py-3.5 text-right">Ilość</th>
                  <th className="px-5 py-3.5">Użytkownik</th>
                  <th className="px-5 py-3.5">Zlecenie / Uwagi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {isTxLoading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-zinc-500">
                      Ładowanie historii...
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-zinc-500">
                      Brak ruchów magazynowych.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => {
                    const meta = TX_LABELS[tx.type] || {
                      label: tx.type,
                      cls: "bg-zinc-800 text-zinc-300 border-zinc-700",
                    };
                    return (
                      <tr key={tx.id} className="hover:bg-zinc-900/40">
                        <td className="px-5 py-3.5 text-xs text-zinc-400">
                          {new Date(tx.createdAt).toLocaleString("pl-PL")}
                        </td>
                        <td className="px-5 py-3.5 text-zinc-200 font-medium">
                          {tx.part?.name || "—"}
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-xs ${meta.cls}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-bold text-zinc-100">
                          {tx.type === "IN" || tx.type === "UNRESERVE" ? "+" : "-"}
                          {tx.quantity} szt.
                        </td>
                        <td className="px-5 py-3.5 text-xs text-zinc-400">
                          {tx.user?.fullName || "System"}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-zinc-400">
                          {tx.repairOrderId && (
                            <Link
                              href={`/orders/${tx.repairOrderId}`}
                              className="text-cyan-400 hover:underline mr-2"
                            >
                              Zlecenie #{tx.repairOrderId.substring(0, 8)}
                            </Link>
                          )}
                          {tx.notes || ""}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <PaginationControls
            page={txPage}
            totalPages={txTotalPages}
            onPageChange={setTxPage}
          />
        </GlassCard>
      )}

      {/* Add/Edit Part Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-100 sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-xl text-amber-400">
              {editingPart ? "Edytuj część" : "Dodaj nową część"}
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              Uzupełnij dane części oraz próg alertu minimalnego stanu.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSavePart} className="grid gap-3 py-2">
            <div className="grid gap-1.5">
              <Label>Nazwa *</Label>
              <Input
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                className="bg-zinc-900 border-zinc-800"
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Numer OEM</Label>
                <Input
                  value={formData.oemNumber}
                  onChange={(e) =>
                    setFormData({ ...formData, oemNumber: e.target.value })
                  }
                  className="bg-zinc-900 border-zinc-800"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Producent</Label>
                <Input
                  value={formData.manufacturer}
                  onChange={(e) =>
                    setFormData({ ...formData, manufacturer: e.target.value })
                  }
                  className="bg-zinc-900 border-zinc-800"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Dostawca</Label>
                <select
                  value={formData.supplierId}
                  onChange={(e) =>
                    setFormData({ ...formData, supplierId: e.target.value })
                  }
                  className="flex h-9 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 text-sm text-zinc-100"
                >
                  <option value="">-- Brak --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Cena jednostkowa (PLN) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={formData.unitPrice}
                  onChange={(e) =>
                    setFormData({ ...formData, unitPrice: e.target.value })
                  }
                  className="bg-zinc-900 border-zinc-800"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="grid gap-1.5">
                <Label>Ilość</Label>
                <Input
                  type="number"
                  value={formData.quantity}
                  onChange={(e) =>
                    setFormData({ ...formData, quantity: e.target.value })
                  }
                  className="bg-zinc-900 border-zinc-800"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Min. próg</Label>
                <Input
                  type="number"
                  value={formData.minQuantity}
                  onChange={(e) =>
                    setFormData({ ...formData, minQuantity: e.target.value })
                  }
                  className="bg-zinc-900 border-zinc-800"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Regał</Label>
                <Input
                  value={formData.shelfLocation}
                  onChange={(e) =>
                    setFormData({ ...formData, shelfLocation: e.target.value })
                  }
                  className="bg-zinc-900 border-zinc-800"
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Kod kreskowy</Label>
              <Input
                value={formData.barcode}
                onChange={(e) =>
                  setFormData({ ...formData, barcode: e.target.value })
                }
                className="bg-zinc-900 border-zinc-800"
              />
            </div>
            <DialogFooter>
              <DialogClose className="inline-flex h-9 items-center justify-center rounded-lg border border-zinc-700 px-4 text-sm text-zinc-300 hover:bg-zinc-800">
                Anuluj
              </DialogClose>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="bg-amber-600 hover:bg-amber-500 text-white"
              >
                {isSubmitting ? "Zapisywanie..." : "Zapisz"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Stock Movement Dialog */}
      <Dialog
        open={Boolean(movementPart)}
        onOpenChange={(open) => !open && setMovementPart(null)}
      >
        <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-100 sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle
              className={
                movementType === "IN" ? "text-emerald-400" : "text-amber-400"
              }
            >
              {movementType === "IN"
                ? "Przyjęcie na magazyn (+)"
                : "Wydanie z magazynu (-)"}
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              {movementPart?.name} (obecny stan: {movementPart?.quantity} szt.,
              zarezerwowane: {movementPart?.reservedQuantity} szt.)
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleStockMovement} className="grid gap-4 py-2">
            <div className="grid gap-1.5">
              <Label>Ilość *</Label>
              <Input
                type="number"
                min="1"
                value={movementQty}
                onChange={(e) => setMovementQty(e.target.value)}
                className="bg-zinc-900 border-zinc-800"
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Uwagi (opcjonalnie)</Label>
              <Input
                value={movementNotes}
                onChange={(e) => setMovementNotes(e.target.value)}
                placeholder={
                  movementType === "IN"
                    ? "np. Dostawa FV/2026/123"
                    : "np. Korekta stanu / ubytek"
                }
                className="bg-zinc-900 border-zinc-800"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMovementPart(null)}
                className="border-zinc-700 text-zinc-300"
              >
                Anuluj
              </Button>
              <Button
                type="submit"
                disabled={isMoving}
                className={
                  movementType === "IN"
                    ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                    : "bg-amber-600 hover:bg-amber-500 text-white"
                }
              >
                {isMoving ? "Przetwarzanie..." : "Zatwierdź"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
