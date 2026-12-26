"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Edit,
  Car,
  User,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Wrench,
  Image as ImageIcon,
  Upload,
  Loader2,
  FileText,
  Settings,
  Trash2,
  Receipt,
  Download,
  Plus,
  PackagePlus,
  Unlink,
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
import { downloadAuthenticatedFile } from "@/lib/download-auth-file";

import { RepairOrder } from "@/types/models";

interface OrderEstimateItem {
  id: string;
  type: "PART" | "LABOR";
  name: string;
  quantity: number;
  unitPrice: string | number;
  taxRate: string | number;
  totalNet: string | number;
  totalGross: string | number;
}

interface OrderEstimate {
  id: string;
  status: string;
  totalNet: string | number;
  totalGross: string | number;
  createdAt: string;
  items?: OrderEstimateItem[];
}

interface AttachmentItem {
  id: string;
  originalFileName?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
}

interface MechanicOption {
  id: string;
  fullName: string;
}

interface InventoryPartOption {
  id: string;
  name: string;
  oemNumber?: string | null;
  quantity?: number | null;
  reservedQuantity?: number | null;
  unitPrice?: string | number | null;
}

export type RepairOrderDetail = RepairOrder & {
  parts?: Array<{
    id: string;
    quantity: number;
    priceAtUsage: number;
    part: { id: string; name: string; oemNumber?: string };
  }>;
  estimates?: OrderEstimate[];
};

const ORDER_STATUS_LABELS: Record<string, string> = {
  NEW: "NOWE",
  WAITING: "OCZEKUJE",
  DIAGNOSING: "DIAGNOZA",
  REPAIRING: "W NAPRAWIE",
  READY: "GOTOWE DO ODBIORU",
  COMPLETED: "ZAKOŃCZONE",
  DELIVERED: "WYDANE",
  CANCELLED: "ANULOWANE",
};

const ORDER_TRANSITIONS: Record<string, string[]> = {
  NEW: ["WAITING", "DIAGNOSING", "CANCELLED"],
  WAITING: ["DIAGNOSING", "CANCELLED"],
  DIAGNOSING: ["REPAIRING", "WAITING", "CANCELLED"],
  REPAIRING: ["READY", "CANCELLED"],
  READY: ["COMPLETED", "REPAIRING"],
  COMPLETED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

const getStatusBadgeClass = (status: string) => {
  switch (status) {
    case "NEW":
      return "bg-zinc-800 text-zinc-300 border-zinc-700";
    case "WAITING":
      return "bg-slate-500/10 text-slate-300 border-slate-500/30";
    case "DIAGNOSING":
      return "bg-amber-500/10 text-amber-400 border-amber-500/20";
    case "REPAIRING":
      return "bg-blue-500/10 text-blue-400 border-blue-500/20";
    case "READY":
      return "bg-cyan-500/10 text-cyan-400 border-cyan-500/30";
    case "COMPLETED":
    case "DELIVERED":
      return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
    case "CANCELLED":
      return "bg-red-500/10 text-red-400 border-red-500/20";
    default:
      return "bg-zinc-800 text-zinc-400 border-zinc-700";
  }
};

type EditFormState = {
  status: string;
  reportedIssue: string;
  diagnosis: string;
  mechanicNotes: string;
  estimatedCost: string;
  finalCost: string;
  laborCost: string;
  marginPercentage: string;
  assignedMechanicId: string;
};

const EMPTY_EDIT_FORM: EditFormState = {
  status: "",
  reportedIssue: "",
  diagnosis: "",
  mechanicNotes: "",
  estimatedCost: "",
  finalCost: "",
  laborCost: "",
  marginPercentage: "",
  assignedMechanicId: "",
};

const formatPln = (value: string | number | null | undefined) =>
  `${new Intl.NumberFormat("pl-PL", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0)} PLN`;

export default function RepairOrderProfilePage() {
  const { user } = useAuth();
  const isAdminOrOwner = user?.role === "ADMIN" || user?.role === "OWNER";
  const canManageInvoices = isAdminOrOwner || user?.role === "RECEPTIONIST";
  const isMechanic = user?.role === "MECHANIC";

  const params = useParams();
  const router = useRouter();
  const [order, setOrder] = useState<RepairOrderDetail | null>(null);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);

  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [isGeneratingInvoice, setIsGeneratingInvoice] = useState(false);
  const [isUpdatingInvoice, setIsUpdatingInvoice] = useState(false);
  const [isDownloadingInvoice, setIsDownloadingInvoice] = useState(false);
  const [isUnlinkingInvoice, setIsUnlinkingInvoice] = useState(false);
  const [invoiceNotice, setInvoiceNotice] = useState<{
    status: "not_found" | "unavailable";
    message: string;
  } | null>(null);

  const [editForm, setEditForm] = useState<EditFormState>(EMPTY_EDIT_FORM);
  const [initialEditForm, setInitialEditForm] =
    useState<EditFormState>(EMPTY_EDIT_FORM);

  const [mechanics, setMechanics] = useState<MechanicOption[]>([]);

  // Parts logic
  const [isPartDialogOpen, setIsPartDialogOpen] = useState(false);
  const [inventoryParts, setInventoryParts] = useState<InventoryPartOption[]>([]);
  const [selectedPartId, setSelectedPartId] = useState("");
  const [selectedPartQuantity, setSelectedPartQuantity] = useState("1");
  const [isAddingPart, setIsAddingPart] = useState(false);

  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "/api";

  const fetchInventory = async () => {
    try {
      const res = await fetch(`${baseUrl}/parts?limit=100`);
      if (res.ok) {
        const payload = await res.json();
        setInventoryParts(
          Array.isArray(payload)
            ? payload
            : Array.isArray(payload?.data)
              ? payload.data
              : [],
        );
      } else {
        toast.error("Nie udało się pobrać listy części z magazynu.");
      }
    } catch {
      toast.error("Błąd pobierania części z magazynu.");
      setInventoryParts([]);
    }
  };

  const refreshOrder = useCallback(async () => {
    const res = await fetch(`${baseUrl}/repair-orders/${params.id}`);
    if (!res.ok) {
      throw new Error("Failed to fetch order");
    }
    const data = await res.json();
    setOrder(data);
    return data as RepairOrderDetail;
  }, [baseUrl, params.id]);

  useEffect(() => {
    if (isMechanic || !user) {
      return;
    }
    let active = true;
    const loadMechanics = async () => {
      try {
        const res = await fetch(`${baseUrl}/appointments/mechanics`);
        if (!active) return;
        if (res.ok) {
          const list = await res.json();
          setMechanics(Array.isArray(list) ? list : []);
        }
      } catch {
        if (active) setMechanics([]);
      }
    };
    void loadMechanics();
    return () => {
      active = false;
    };
  }, [isMechanic, user, baseUrl]);

  useEffect(() => {
    const fetchOrder = async () => {
      try {
        const data = await refreshOrder();
        setInvoiceNotice(null);

        if (
          data.invoiceId &&
          !data.invoiceId.startsWith("PENDING:") &&
          canManageInvoices
        ) {
          try {
            const checkRes = await fetch(
              `${baseUrl}/repair-orders/${params.id}/invoice-check`,
            );
            if (checkRes.ok) {
              const checkData = await checkRes.json();
              if (checkData.status === "not_found") {
                setInvoiceNotice({
                  status: "not_found",
                  message:
                    "Powiązana faktura nie została odnaleziona w inFakt (HTTP 404). Powiązanie zachowano do decyzji użytkownika.",
                });
              } else if (checkData.status === "unavailable") {
                setInvoiceNotice({
                  status: "unavailable",
                  message:
                    checkData.message ||
                    "Chwilowy brak połączenia z inFakt — powiązanie faktury zostało zachowane.",
                });
              }
            }
          } catch {
            setInvoiceNotice({
              status: "unavailable",
              message:
                "Brak odpowiedzi z inFakt podczas weryfikacji faktury — powiązanie zachowane.",
            });
          }
        }
      } catch {
        toast.error("Nie udało się pobrać danych zlecenia.");
        setOrder(null);
      } finally {
        setIsLoading(false);
      }
    };
    const fetchAttachments = async () => {
      try {
        const res = await fetch(
          `${baseUrl}/attachments/entity/REPAIR_ORDER/${params.id}`,
        );
        if (res.ok) {
          const data = await res.json();
          setAttachments(data);
        }
      } catch {
        // silent
      }
    };
    if (params.id) {
      void fetchOrder();
      void fetchAttachments();
    }
  }, [params.id, canManageInvoices, baseUrl, refreshOrder]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);
    formData.append("entityType", "REPAIR_ORDER");
    formData.append("entityId", params.id as string);

    setIsUploading(true);
    try {
      const res = await fetch(`${baseUrl}/attachments`, {
        method: "POST",
        body: formData,
      });
      if (res.ok) {
        const newAttachment = await res.json();
        setAttachments((prev) => [newAttachment, ...prev]);
        toast.success("Zdjęcie wgrane pomyślnie!");
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.message || "Błąd podczas wgrywania zdjęcia.");
      }
    } catch {
      toast.error("Błąd połączenia podczas wgrywania.");
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  const openEditDialog = () => {
    if (!order) return;
    const initial: EditFormState = {
      status: order.status,
      reportedIssue: order.reportedIssue || "",
      diagnosis: order.diagnosis || "",
      mechanicNotes: order.mechanicNotes || "",
      estimatedCost:
        order.estimatedCost !== null && order.estimatedCost !== undefined
          ? String(order.estimatedCost)
          : "",
      finalCost:
        order.finalCost !== null && order.finalCost !== undefined
          ? String(order.finalCost)
          : "",
      laborCost:
        order.laborCost !== null && order.laborCost !== undefined
          ? String(order.laborCost)
          : "",
      marginPercentage:
        order.marginPercentage !== null && order.marginPercentage !== undefined
          ? String(order.marginPercentage)
          : "",
      assignedMechanicId: order.assignedMechanicId || "",
    };
    setInitialEditForm(initial);
    setEditForm(initial);
    setIsEditDialogOpen(true);
  };

  const handleCostFieldChange = (
    field: "laborCost" | "marginPercentage",
    value: string,
  ) => {
    setEditForm((prev) => {
      const next = { ...prev, [field]: value };
      const hasAcceptedEstimate = Boolean(
        order?.estimates?.some((e) => e.status === "ACCEPTED"),
      );
      if (!hasAcceptedEstimate && order) {
        const partsCost = (order.parts || []).reduce(
          (sum, p) => sum + Number(p.priceAtUsage) * p.quantity,
          0,
        );
        const labor = parseFloat(next.laborCost) || 0;
        const margin = parseFloat(next.marginPercentage) || 0;
        const newFinal = labor + partsCost * (1 + margin / 100);
        if (Number.isFinite(newFinal)) {
          next.finalCost = newFinal.toFixed(2);
        }
      }
      return next;
    });
  };

  const openAddPartDialog = () => {
    void fetchInventory();
    setIsPartDialogOpen(true);
  };

  const handleAddPart = async () => {
    if (!selectedPartId || !selectedPartQuantity) {
      toast.error("Wybierz część i podaj ilość.");
      return;
    }
    setIsAddingPart(true);
    try {
      const res = await fetch(`${baseUrl}/repair-orders/${params.id}/parts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partId: selectedPartId,
          quantity: parseInt(selectedPartQuantity, 10),
        }),
      });
      if (res.ok) {
        toast.success("Część dodana do zlecenia.");
        setIsPartDialogOpen(false);
        setSelectedPartId("");
        setSelectedPartQuantity("1");
        await refreshOrder();
      } else {
        const errorData = await res.json().catch(() => ({}));
        toast.error(errorData.message || "Błąd podczas dodawania części.");
      }
    } catch {
      toast.error("Błąd serwera.");
    } finally {
      setIsAddingPart(false);
    }
  };

  const handleRemovePart = async (partId: string) => {
    if (
      !window.confirm(
        "Czy na pewno chcesz usunąć tę część ze zlecenia? Wróci ona do magazynu.",
      )
    )
      return;
    try {
      const res = await fetch(
        `${baseUrl}/repair-orders/${params.id}/parts/${partId}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        toast.success("Część usunięta ze zlecenia.");
        await refreshOrder();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.message || "Błąd podczas usuwania części.");
      }
    } catch {
      toast.error("Błąd serwera.");
    }
  };

  const handleDownloadInvoice = async () => {
    if (!params.id) {
      toast.error("Brak identyfikatora zlecenia.");
      return;
    }

    const orderId = String(params.id);
    setIsDownloadingInvoice(true);
    toast.info("Pobieranie faktury...", { id: "download-invoice" });

    try {
      await downloadAuthenticatedFile(
        `${baseUrl}/repair-orders/${orderId}/invoice-pdf`,
        `Faktura_${orderId.substring(0, 8)}.pdf`,
      );
      toast.success("Faktura została pobrana.", { id: "download-invoice" });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Nie udało się pobrać faktury.",
        { id: "download-invoice" },
      );
    } finally {
      setIsDownloadingInvoice(false);
    }
  };

  const handleUnlinkInvoice = async () => {
    if (
      !window.confirm(
        "Odpiąć brakującą fakturę od tego zlecenia? Operacja powiedzie się tylko, jeśli inFakt potwierdzi jej brak (HTTP 404).",
      )
    ) {
      return;
    }
    setIsUnlinkingInvoice(true);
    try {
      const res = await fetch(
        `${baseUrl}/repair-orders/${params.id}/invoice-link`,
        { method: "DELETE" },
      );
      if (res.ok) {
        toast.success("Powiązanie z nieistniejącą fakturą zostało usunięte.");
        setInvoiceNotice(null);
        await refreshOrder();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.message || "Nie udało się odpiąć faktury.");
      }
    } catch {
      toast.error("Błąd połączenia z serwerem.");
    } finally {
      setIsUnlinkingInvoice(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;

    const payload: Record<string, unknown> = {};

    if (editForm.status !== initialEditForm.status) {
      payload.status = editForm.status;
    }
    if (editForm.diagnosis !== initialEditForm.diagnosis) {
      payload.diagnosis = editForm.diagnosis;
    }
    if (editForm.mechanicNotes !== initialEditForm.mechanicNotes) {
      payload.mechanicNotes = editForm.mechanicNotes;
    }

    if (!isMechanic) {
      if (editForm.reportedIssue !== initialEditForm.reportedIssue) {
        payload.reportedIssue = editForm.reportedIssue;
      }
      if (editForm.estimatedCost !== initialEditForm.estimatedCost) {
        payload.estimatedCost =
          editForm.estimatedCost !== ""
            ? parseFloat(editForm.estimatedCost)
            : null;
      }
      if (editForm.laborCost !== initialEditForm.laborCost) {
        payload.laborCost =
          editForm.laborCost !== "" ? parseFloat(editForm.laborCost) : null;
      }
      if (editForm.marginPercentage !== initialEditForm.marginPercentage) {
        payload.marginPercentage =
          editForm.marginPercentage !== ""
            ? parseFloat(editForm.marginPercentage)
            : null;
      }
      if (editForm.finalCost !== initialEditForm.finalCost) {
        payload.finalCost =
          editForm.finalCost !== "" ? parseFloat(editForm.finalCost) : null;
      }
      if (editForm.assignedMechanicId !== initialEditForm.assignedMechanicId) {
        payload.assignedMechanicId = editForm.assignedMechanicId || null;
      }
    }

    if (Object.keys(payload).length === 0) {
      setIsEditDialogOpen(false);
      toast.info("Brak zmian do zapisania.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`${baseUrl}/repair-orders/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setIsEditDialogOpen(false);
        const updated = await res.json();
        setOrder(updated);
        toast.success("Zlecenie zaktualizowane.");
      } else {
        const err = await res.json().catch(() => ({}));
        const message = Array.isArray(err.message)
          ? err.message.join(", ")
          : err.message || "Wystąpił błąd podczas aktualizacji zlecenia.";
        toast.error(message);
      }
    } catch {
      toast.error("Błąd połączenia z serwerem.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickStatusChange = async (
    nextStatus: string,
    confirmMsg?: string,
  ) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setIsCompleting(true);
    try {
      const res = await fetch(`${baseUrl}/repair-orders/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        const updated = await res.json();
        setOrder(updated);
        toast.success(
          `Status zlecenia zmieniony na: ${ORDER_STATUS_LABELS[nextStatus] || nextStatus}`,
        );
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(
          err.message || "Wystąpił błąd podczas zmiany statusu zlecenia.",
        );
      }
    } catch {
      toast.error("Błąd połączenia z serwerem.");
    } finally {
      setIsCompleting(false);
    }
  };

  const handleDeleteOrder = async () => {
    setIsDeleting(true);
    try {
      const res = await fetch(`${baseUrl}/repair-orders/${params.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast.success("Zlecenie zostało trwale usunięte.");
        router.push("/orders");
      } else {
        const errorData = await res.json().catch(() => ({}));
        if (
          errorData.message?.includes("Foreign key constraint") ||
          res.status === 409
        ) {
          toast.error("Nie można usunąć zlecenia ze względu na powiązane dane.");
        } else {
          toast.error(
            errorData.message || "Wystąpił błąd podczas usuwania zlecenia.",
          );
        }
        setIsDeleteDialogOpen(false);
      }
    } catch {
      toast.error("Błąd połączenia z serwerem.");
      setIsDeleteDialogOpen(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleGenerateInvoice = async () => {
    if (!order?.finalCost) {
      toast.error(
        "Zlecenie musi mieć wpisany koszt końcowy, aby wystawić fakturę.",
      );
      return;
    }

    setIsGeneratingInvoice(true);
    try {
      const res = await fetch(`${baseUrl}/repair-orders/${params.id}/invoice`, {
        method: "POST",
      });
      if (res.ok) {
        const updated = await res.json();
        setOrder(updated);
        setInvoiceNotice(null);
        toast.success("Faktura w inFakt została pomyślnie utworzona!");
      } else {
        const errorData = await res.json().catch(() => ({}));
        toast.error(
          errorData.message || "Wystąpił błąd podczas generowania faktury.",
        );
      }
    } catch {
      toast.error(
        "Błąd połączenia z serwerem. Czy skonfigurowano klucz w inFakt?",
      );
    } finally {
      setIsGeneratingInvoice(false);
    }
  };

  const handleUpdateInvoiceStatus = async (status: string) => {
    setIsUpdatingInvoice(true);
    try {
      const res = await fetch(
        `${baseUrl}/repair-orders/${params.id}/invoice-status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        },
      );
      if (res.ok) {
        toast.success(
          `Status faktury zmieniony na: ${status === "draft" ? "Szkic" : status === "printed" ? "Do zapłaty" : "Opłacona"}`,
        );
      } else {
        const errorData = await res.json().catch(() => ({}));
        toast.error(errorData.message || "Błąd zmiany statusu faktury.");
      }
    } catch {
      toast.error("Błąd serwera.");
    } finally {
      setIsUpdatingInvoice(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full p-20">
        <div className="animate-pulse text-emerald-500 font-medium text-lg">
          Ładowanie zlecenia...
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="p-10 text-center">
        <h2 className="text-2xl text-red-400">Nie znaleziono zlecenia.</h2>
        <button
          onClick={() => router.push("/orders")}
          className="mt-4 bg-zinc-800 px-4 py-2 rounded-lg"
        >
          Wróć do listy
        </button>
      </div>
    );
  }

  const allowedStatusOptions = Array.from(
    new Set([order.status, ...(ORDER_TRANSITIONS[order.status] || [])]),
  );
  const isOrderFrozen =
    order.status === "COMPLETED" ||
    order.status === "DELIVERED" ||
    order.status === "CANCELLED";
  const canOpenEdit =
    allowedStatusOptions.length > 1 || !isOrderFrozen;
  const acceptedEstimate = order.estimates?.find(
    (e) => e.status === "ACCEPTED",
  );

  return (
    <div className="flex flex-col gap-6 sm:gap-8 p-1 sm:p-2 md:p-4 max-w-7xl mx-auto w-full animate-in fade-in slide-in-from-bottom-8 duration-700">
      {/* Navigation */}
      <div>
        <Link
          href="/orders"
          className="inline-flex items-center text-sm font-medium text-zinc-400 hover:text-emerald-400 transition-colors mb-4 group"
        >
          <ArrowLeft className="mr-2 h-4 w-4 group-hover:-translate-x-1 transition-transform" />
          Wróć do listy zleceń
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4 sm:gap-5 min-w-0">
          <div className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-2xl bg-gradient-to-br from-emerald-900 to-teal-900 border-2 border-emerald-500/50 flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-500/20">
            <Wrench className="h-7 w-7 sm:h-8 sm:w-8" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-emerald-400 to-teal-600 flex items-center gap-3 sm:gap-4 flex-wrap">
              Zlecenie #{order.id.substring(0, 8).toUpperCase()}
              <span
                className={`text-sm px-3 py-1 rounded-full border shadow-sm ${getStatusBadgeClass(order.status)}`}
              >
                {ORDER_STATUS_LABELS[order.status] || order.status}
              </span>
            </h1>
            <div className="flex items-center gap-3 mt-2 text-sm">
              <span className="text-zinc-500 flex items-center gap-1.5">
                <Clock className="w-4 h-4" /> Utworzono:{" "}
                {new Date(order.createdAt).toLocaleString("pl-PL")}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/orders/${order.id}/intake`}
            className="border border-blue-500/30 text-blue-400 bg-transparent hover:bg-blue-500/10 hover:text-blue-300 transition-colors rounded-full px-4 h-9 inline-flex items-center justify-center text-sm font-medium"
          >
            <CheckCircle2 className="mr-2 h-4 w-4" /> Protokół
          </Link>
          <Link
            href={`/orders/${order.id}/estimates`}
            className="border border-amber-500/30 text-amber-400 bg-transparent hover:bg-amber-500/10 hover:text-amber-300 transition-colors rounded-full px-4 h-9 inline-flex items-center justify-center text-sm font-medium"
          >
            <FileText className="mr-2 h-4 w-4" /> Kosztorysy
          </Link>
          {canOpenEdit && (
            <Button
              onClick={openEditDialog}
              className="border border-emerald-500/30 text-emerald-400 bg-transparent hover:bg-emerald-500/10 hover:text-emerald-300 transition-colors rounded-full px-4 h-9 inline-flex items-center justify-center text-sm font-medium"
            >
              <Edit className="mr-2 h-4 w-4" /> Edytuj
            </Button>
          )}

          {order.customer &&
            canManageInvoices &&
            (order.invoiceId ? (
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  onChange={(e) => handleUpdateInvoiceStatus(e.target.value)}
                  disabled={isUpdatingInvoice}
                  className="bg-indigo-900/50 text-indigo-200 border border-indigo-500/30 rounded-full px-3 h-9 text-sm focus-visible:outline-none"
                  defaultValue="draft"
                >
                  <option value="draft" disabled>
                    Zmień status faktury...
                  </option>
                  <option value="draft">Szkic (Draft)</option>
                  <option value="printed">Do zapłaty (Wystawiona)</option>
                  <option value="paid">Opłacona</option>
                </select>
                <Button
                  onClick={handleDownloadInvoice}
                  disabled={isDownloadingInvoice}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white rounded-full px-4 h-9 inline-flex items-center justify-center text-sm font-medium shadow-lg shadow-indigo-500/20 transition-colors border-0"
                >
                  {isDownloadingInvoice ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="mr-2 h-4 w-4" />
                  )}
                  {isDownloadingInvoice ? "Pobieranie..." : "Pobierz Fakturę"}
                </Button>
              </div>
            ) : (
              <Button
                onClick={handleGenerateInvoice}
                disabled={isGeneratingInvoice}
                className="bg-indigo-600/10 hover:bg-indigo-500/20 text-indigo-400 border border-indigo-500/20 rounded-full px-4 h-9 inline-flex items-center justify-center text-sm font-medium transition-colors"
              >
                {isGeneratingInvoice ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Receipt className="mr-2 h-4 w-4" />
                )}
                {isGeneratingInvoice
                  ? "Tworzenie..."
                  : "Wystaw Fakturę (inFakt)"}
              </Button>
            ))}

          {isAdminOrOwner && !isOrderFrozen && (
            <Button
              onClick={() => setIsDeleteDialogOpen(true)}
              className="bg-red-500/10 hover:bg-red-500/20 text-red-500 rounded-full px-4 h-9 transition-all border border-red-500/20 inline-flex items-center justify-center"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}

          {order.status === "REPAIRING" && (
            <Button
              onClick={() => void handleQuickStatusChange("READY")}
              disabled={isCompleting}
              className="bg-cyan-600 hover:bg-cyan-500 text-white rounded-full px-4 h-9 inline-flex items-center justify-center text-sm font-medium shadow-lg shadow-cyan-500/20 transition-colors border-0"
            >
              <CheckCircle2 className="mr-2 h-4 w-4" />{" "}
              {isCompleting ? "Zapisywanie..." : "Oznacz jako gotowe"}
            </Button>
          )}

          {order.status === "READY" && (
            <Button
              onClick={() =>
                void handleQuickStatusChange(
                  "COMPLETED",
                  "Czy na pewno chcesz zakończyć to zlecenie? Części zostaną trwale zdjęte ze stanu magazynu, a status zmieni się na ZAKOŃCZONE.",
                )
              }
              disabled={isCompleting}
              className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-full px-4 h-9 inline-flex items-center justify-center text-sm font-medium shadow-lg shadow-emerald-500/20 transition-colors border-0"
            >
              <CheckCircle2 className="mr-2 h-4 w-4" />{" "}
              {isCompleting ? "Zakańczanie..." : "Zakończ Naprawę"}
            </Button>
          )}

          {order.status === "COMPLETED" && !isMechanic && (
            <Button
              onClick={() => void handleQuickStatusChange("DELIVERED")}
              disabled={isCompleting}
              className="bg-emerald-600/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 rounded-full px-4 h-9 inline-flex items-center justify-center text-sm font-medium transition-colors"
            >
              <CheckCircle2 className="mr-2 h-4 w-4" /> Wydaj pojazd
            </Button>
          )}
        </div>
      </div>

      {invoiceNotice && (
        <div
          className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm ${
            invoiceNotice.status === "not_found"
              ? "bg-red-500/10 border-red-500/30 text-red-200"
              : "bg-amber-500/10 border-amber-500/30 text-amber-200"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{invoiceNotice.message}</span>
          </div>
          {invoiceNotice.status === "not_found" && canManageInvoices && (
            <Button
              size="sm"
              variant="outline"
              disabled={isUnlinkingInvoice}
              onClick={handleUnlinkInvoice}
              className="border-red-500/40 text-red-200 hover:bg-red-500/20 shrink-0"
            >
              <Unlink className="w-4 h-4 mr-1.5" />
              {isUnlinkingInvoice ? "Odpinanie..." : "Odepnij powiązanie"}
            </Button>
          )}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-100 sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="text-xl text-red-400">
              Usuń Zlecenie
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              Czy na pewno chcesz usunąć to zlecenie naprawy? Ta operacja jest
              nieodwracalna. Załączone zdjęcia zostaną odpięte.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <DialogClose className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-lg border border-zinc-700 bg-transparent px-4 text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors">
              Anuluj
            </DialogClose>
            <Button
              type="button"
              disabled={isDeleting}
              onClick={handleDeleteOrder}
              className="bg-red-600 hover:bg-red-500 text-white border-0"
            >
              {isDeleting ? "Usuwanie..." : "Tak, usuń trwale"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Order Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-100 sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="text-xl text-emerald-400">
              Edytuj zlecenie
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4 max-h-[60vh] overflow-y-auto pr-2">
            <div className="grid gap-2">
              <Label htmlFor="status" className="text-zinc-300">
                Status
              </Label>
              <select
                id="status"
                value={editForm.status}
                onChange={(e) =>
                  setEditForm({ ...editForm, status: e.target.value })
                }
                className="flex h-10 w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1 text-sm text-zinc-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-500"
              >
                {allowedStatusOptions.map((st) => (
                  <option key={st} value={st}>
                    {ORDER_STATUS_LABELS[st] || st} ({st})
                  </option>
                ))}
              </select>
            </div>

            {!isMechanic && !isOrderFrozen && (
              <>
                <div className="grid gap-2">
                  <Label htmlFor="assignedMechanicId" className="text-zinc-300">
                    Przypisany Mechanik
                  </Label>
                  <select
                    id="assignedMechanicId"
                    value={editForm.assignedMechanicId}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        assignedMechanicId: e.target.value,
                      })
                    }
                    className="flex h-10 w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1 text-sm text-zinc-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-500"
                  >
                    <option value="">-- Brak / Nieprzypisany --</option>
                    {mechanics.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="reportedIssue" className="text-zinc-300">
                    Zgłoszony problem
                  </Label>
                  <textarea
                    id="reportedIssue"
                    value={editForm.reportedIssue}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        reportedIssue: e.target.value,
                      })
                    }
                    className="flex w-full rounded-md px-3 py-2 text-sm bg-zinc-900 border border-zinc-800 text-zinc-100 min-h-[80px]"
                  />
                </div>
              </>
            )}

            {!isOrderFrozen && (
              <>
                <div className="grid gap-2">
                  <Label htmlFor="diagnosis" className="text-zinc-300">
                    Diagnoza warsztatu
                  </Label>
                  <textarea
                    id="diagnosis"
                    value={editForm.diagnosis}
                    onChange={(e) =>
                      setEditForm({ ...editForm, diagnosis: e.target.value })
                    }
                    className="flex w-full rounded-md px-3 py-2 text-sm bg-zinc-900 border border-zinc-800 text-zinc-100 min-h-[80px]"
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="mechanicNotes" className="text-zinc-300">
                    Notatki mechanika / Zakres prac
                  </Label>
                  <textarea
                    id="mechanicNotes"
                    value={editForm.mechanicNotes}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        mechanicNotes: e.target.value,
                      })
                    }
                    className="flex w-full rounded-md px-3 py-2 text-sm bg-zinc-900 border border-zinc-800 text-zinc-100 min-h-[80px]"
                  />
                </div>
              </>
            )}

            {!isMechanic && !isOrderFrozen && (
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2 col-span-2 md:col-span-1">
                  <Label htmlFor="editEstimatedCost" className="text-zinc-300">
                    Szacowany Koszt brutto (PLN)
                  </Label>
                  <Input
                    id="editEstimatedCost"
                    type="number"
                    step="0.01"
                    value={editForm.estimatedCost}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        estimatedCost: e.target.value,
                      })
                    }
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-emerald-500"
                  />
                </div>
                <div className="grid gap-2 col-span-2 md:col-span-1">
                  <Label htmlFor="editLaborCost" className="text-zinc-300">
                    Robocizna brutto (PLN)
                  </Label>
                  <Input
                    id="editLaborCost"
                    type="number"
                    step="0.01"
                    value={editForm.laborCost}
                    onChange={(e) =>
                      handleCostFieldChange("laborCost", e.target.value)
                    }
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-emerald-500"
                  />
                </div>
                <div className="grid gap-2 col-span-2 md:col-span-1">
                  <Label htmlFor="editMargin" className="text-zinc-300">
                    Marża na częściach (%)
                  </Label>
                  <Input
                    id="editMargin"
                    type="number"
                    step="0.01"
                    value={editForm.marginPercentage}
                    onChange={(e) =>
                      handleCostFieldChange("marginPercentage", e.target.value)
                    }
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-emerald-500"
                    placeholder="np. 20"
                  />
                </div>
                <div className="grid gap-2 col-span-2 md:col-span-1">
                  <Label
                    htmlFor="editFinalCost"
                    className="text-zinc-300 font-bold text-emerald-400"
                  >
                    Koszt Końcowy brutto (PLN)
                  </Label>
                  <Input
                    id="editFinalCost"
                    type="number"
                    step="0.01"
                    value={editForm.finalCost}
                    onChange={(e) =>
                      setEditForm({ ...editForm, finalCost: e.target.value })
                    }
                    className="bg-emerald-500/10 border-emerald-500/30 text-emerald-400 focus-visible:ring-emerald-500 font-bold"
                  />
                  <span className="text-xs text-zinc-500">
                    {acceptedEstimate
                      ? "Aktywny kosztorys — zmiana opisu zachowa kwotę wyceny."
                      : "Przeliczany przy zmianie robocizny/marży; możesz nadpisać."}
                  </span>
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <DialogClose className="inline-flex h-9 items-center justify-center rounded-lg border border-zinc-700 bg-transparent px-4 text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white">
              Anuluj
            </DialogClose>
            <Button
              type="submit"
              disabled={isSubmitting}
              onClick={handleEditSubmit}
              className="bg-emerald-600 hover:bg-emerald-500 text-white border-0"
            >
              {isSubmitting ? "Zapisywanie..." : "Zapisz Zmiany"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Part Dialog */}
      <Dialog open={isPartDialogOpen} onOpenChange={setIsPartDialogOpen}>
        <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-100 sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="text-xl text-cyan-400">
              Zarezerwuj część z magazynu
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              Część zostanie zarezerwowana na magazynie dla tego zlecenia.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label className="text-zinc-300">Część</Label>
              <select
                value={selectedPartId}
                onChange={(e) => setSelectedPartId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1 text-sm text-zinc-100"
              >
                <option value="">-- Wybierz część z magazynu --</option>
                {inventoryParts.map((part) => {
                  const available =
                    Number(part.quantity || 0) -
                    Number(part.reservedQuantity || 0);
                  return (
                    <option
                      key={part.id}
                      value={part.id}
                      disabled={available <= 0}
                    >
                      {part.name} {part.oemNumber ? `(${part.oemNumber})` : ""}{" "}
                      — dost. {available} szt. ({formatPln(part.unitPrice)})
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="grid gap-2">
              <Label className="text-zinc-300">Ilość</Label>
              <Input
                type="number"
                min={1}
                value={selectedPartQuantity}
                onChange={(e) => setSelectedPartQuantity(e.target.value)}
                className="bg-zinc-900 border-zinc-800"
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose className="inline-flex h-9 items-center justify-center rounded-lg border border-zinc-700 px-4 text-sm text-zinc-300 hover:bg-zinc-800">
              Anuluj
            </DialogClose>
            <Button
              type="button"
              disabled={isAddingPart}
              onClick={handleAddPart}
              className="bg-cyan-600 hover:bg-cyan-500 text-white border-0"
            >
              {isAddingPart ? "Rezerwowanie..." : "Dodaj do zlecenia"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-2">
        {/* Left Column (Entities) */}
        <div className="flex flex-col gap-6 lg:col-span-1">
          <GlassCard className="flex flex-col gap-4">
            <h2 className="text-xl font-bold text-zinc-100 border-b border-zinc-800 pb-2 flex items-center gap-2">
              <Car className="w-5 h-5 text-emerald-500" /> Dotyczy Pojazdu
            </h2>

            {order.vehicle ? (
              <div className="flex flex-col gap-3 mt-2">
                <div className="font-bold text-zinc-100 text-lg">
                  {order.vehicle.make} {order.vehicle.model}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-zinc-500">Rejestracja:</span>
                  <span className="font-mono bg-zinc-900 px-2 py-0.5 rounded border border-zinc-700 text-zinc-200 shadow-inner font-bold tracking-wider">
                    {order.vehicle.licensePlate}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-zinc-500 shrink-0">VIN:</span>
                  <span className="font-mono text-zinc-400 text-xs break-all text-right">
                    {order.vehicle.vin}
                  </span>
                </div>
                <Link
                  href={`/vehicles/${order.vehicle.id}`}
                  className="text-sm text-emerald-400 hover:underline mt-2 inline-flex items-center"
                >
                  Zobacz profil pojazdu &rarr;
                </Link>
              </div>
            ) : (
              <div className="text-zinc-500 italic mt-2">
                Brak przypisanego pojazdu.
              </div>
            )}
          </GlassCard>

          <GlassCard className="flex flex-col gap-4">
            <h2 className="text-xl font-bold text-zinc-100 border-b border-zinc-800 pb-2 flex items-center gap-2">
              <User className="w-5 h-5 text-emerald-500" /> Klient (Zlecający)
            </h2>

            {order.customer ? (
              <div className="flex flex-col gap-3 mt-2">
                <div className="font-bold text-zinc-100 text-lg">
                  {order.customer.fullName}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-zinc-500">Telefon:</span>
                  <span className="font-medium text-zinc-200">
                    {order.customer.phone || "Brak"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-zinc-500">NIP:</span>
                  <span className="font-mono text-zinc-400 text-xs">
                    {order.customer.nip || "-"}
                  </span>
                </div>
                <Link
                  href={`/customers/${order.customer.id}`}
                  className="text-sm text-emerald-400 hover:underline mt-2 inline-flex items-center"
                >
                  Zobacz profil klienta &rarr;
                </Link>
              </div>
            ) : (
              <div className="text-zinc-500 italic mt-2">
                Brak przypisanego klienta.
              </div>
            )}
          </GlassCard>

          <GlassCard className="flex flex-col gap-4 border-l-4 border-l-amber-500">
            <h2 className="text-xl font-bold text-zinc-100 border-b border-zinc-800 pb-2 flex items-center gap-2">
              <User className="w-5 h-5 text-amber-500" /> Przypisany Mechanik
            </h2>

            {order.assignedMechanic ? (
              <div className="flex flex-col gap-3 mt-2">
                <div className="font-bold text-zinc-100 text-lg">
                  {order.assignedMechanic.fullName}
                </div>
              </div>
            ) : (
              <div className="text-zinc-500 italic mt-2">
                Brak przypisanego mechanika.
              </div>
            )}
          </GlassCard>

          <GlassCard className="flex flex-col gap-4 bg-gradient-to-br from-zinc-950/50 to-emerald-950/20 border-emerald-500/10">
            <h2 className="text-xl font-bold text-zinc-100 border-b border-emerald-900/50 pb-2 flex items-center gap-2">
              Szacowany Koszt (brutto)
            </h2>
            <div className="text-4xl font-black text-emerald-400 mt-2 tracking-tight">
              {order.estimatedCost !== null && order.estimatedCost !== undefined
                ? formatPln(order.estimatedCost)
                : "---"}
            </div>
          </GlassCard>
        </div>

        {/* Right Column (Details) */}
        <div className="flex flex-col gap-6 lg:col-span-2">
          <GlassCard className="flex flex-col gap-6">
            <div className="bg-zinc-900/50 rounded-xl p-5 border border-zinc-800/50">
              <h3 className="text-sm font-medium text-zinc-500 mb-1">
                Rozliczenie finansowe (kwoty brutto)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
                <div>
                  <div className="text-xs text-zinc-500">Robocizna brutto</div>
                  <div className="text-lg text-zinc-300 font-medium">
                    {order.laborCost !== null && order.laborCost !== undefined
                      ? formatPln(order.laborCost)
                      : "Nieustalono"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500">Marża na częściach</div>
                  <div className="text-lg text-zinc-300 font-medium">
                    {order.marginPercentage
                      ? `${order.marginPercentage}%`
                      : "Brak"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500">Szacowany koszt</div>
                  <div className="text-lg text-zinc-300 font-medium">
                    {order.estimatedCost !== null &&
                    order.estimatedCost !== undefined
                      ? formatPln(order.estimatedCost)
                      : "Nieustalono"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500">
                    KOSZT KOŃCOWY (brutto)
                  </div>
                  <div className="text-2xl font-bold text-emerald-400">
                    {order.finalCost !== null && order.finalCost !== undefined
                      ? formatPln(order.finalCost)
                      : "Wycena"}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                <FileText className="w-5 h-5 text-zinc-400" /> Zgłoszony
                Problem
              </h3>
              <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50 text-zinc-300 leading-relaxed">
                {order.reportedIssue || (
                  <span className="text-zinc-600 italic">
                    Brak opisu zgłoszenia.
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                <Activity className="w-5 h-5 text-amber-500" /> Diagnoza
                Warsztatu
              </h3>
              <div className="bg-amber-950/10 p-4 rounded-xl border border-amber-900/30 text-zinc-300 leading-relaxed">
                {order.diagnosis || (
                  <span className="text-zinc-600 italic">
                    Diagnoza jeszcze nie została wprowadzona.
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                <Settings className="w-5 h-5 text-blue-500" /> Notatki Mechanika
                / Zakres Prac
              </h3>
              <div className="bg-blue-950/10 p-4 rounded-xl border border-blue-900/30 text-zinc-300 leading-relaxed whitespace-pre-line">
                {order.mechanicNotes || (
                  <span className="text-zinc-600 italic">
                    Brak notatek z przebiegu naprawy.
                  </span>
                )}
              </div>
            </div>
          </GlassCard>

          {/* Aktywny kosztorys (wycena) oddzielony od rezerwacji magazynowych */}
          {acceptedEstimate && (
            <GlassCard className="flex flex-col gap-4 border-l-4 border-l-amber-500">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-amber-400 flex items-center gap-2">
                    <FileText className="h-5 w-5" /> Zaakceptowana wycena #
                    {acceptedEstimate.id.substring(0, 8).toUpperCase()}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Pozycje kosztorysu są niezależne od rezerwacji części na
                    magazynie.
                  </p>
                </div>
                <Link
                  href={`/orders/${order.id}/estimates`}
                  className="text-xs text-amber-400 hover:underline"
                >
                  Otwórz kosztorysy &rarr;
                </Link>
              </div>
              {acceptedEstimate.items && acceptedEstimate.items.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-zinc-500 border-b border-zinc-800">
                      <tr>
                        <th className="py-2 pr-3">Pozycja wyceny</th>
                        <th className="py-2 px-2">Typ</th>
                        <th className="py-2 px-2 text-right">Ilość</th>
                        <th className="py-2 px-2 text-right">Netto</th>
                        <th className="py-2 px-2 text-right">VAT</th>
                        <th className="py-2 pl-2 text-right">Brutto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/40 text-zinc-300">
                      {acceptedEstimate.items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 pr-3 font-medium text-zinc-100">
                            {item.name}
                          </td>
                          <td className="py-2 px-2 text-zinc-400">
                            {item.type === "LABOR" ? "Robocizna" : "Część"}
                          </td>
                          <td className="py-2 px-2 text-right">
                            {item.quantity}
                          </td>
                          <td className="py-2 px-2 text-right">
                            {formatPln(item.totalNet)}
                          </td>
                          <td className="py-2 px-2 text-right text-zinc-400">
                            {Number(item.taxRate).toFixed(0)}%
                          </td>
                          <td className="py-2 pl-2 text-right font-semibold text-amber-300">
                            {formatPln(item.totalGross)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex justify-end gap-6 text-xs border-t border-zinc-800 pt-3 text-zinc-400">
                <span>
                  Razem netto:{" "}
                  <strong className="text-zinc-200">
                    {formatPln(acceptedEstimate.totalNet)}
                  </strong>
                </span>
                <span>
                  Razem brutto:{" "}
                  <strong className="text-amber-400">
                    {formatPln(acceptedEstimate.totalGross)}
                  </strong>
                </span>
              </div>
            </GlassCard>
          )}

          {/* Parts Usage Section (Warehouse Reservations) */}
          <GlassCard className="flex flex-col gap-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-zinc-100 flex items-center">
                  <PackagePlus className="mr-3 h-5 w-5 text-cyan-400" /> Użyte
                  Części (Rezerwacje magazynowe)
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Rezerwacje z magazynu zdejmowane ze stanu przy zakończeniu
                  naprawy.
                </p>
              </div>
              {!isOrderFrozen && (
                <Button
                  onClick={openAddPartDialog}
                  className="bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/20 rounded-full px-4 h-9 inline-flex items-center justify-center text-sm font-medium transition-colors"
                >
                  <Plus className="mr-2 h-4 w-4" /> Dodaj część
                </Button>
              )}
            </div>

            <div className="space-y-3">
              {order.parts && order.parts.length > 0 ? (
                order.parts.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="flex items-center justify-between bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50"
                  >
                    <div>
                      <div className="font-medium text-zinc-100">
                        {item.part.name}
                      </div>
                      {item.part.oemNumber && (
                        <div className="text-xs text-zinc-500 mt-1">
                          OEM: {item.part.oemNumber}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-6">
                      <div className="text-right hidden sm:block">
                        <div className="text-sm font-bold text-zinc-300">
                          {item.quantity} szt.
                        </div>
                        <div className="text-xs text-zinc-500">
                          {item.priceAtUsage} PLN/szt
                        </div>
                      </div>
                      <div className="text-right min-w-[80px]">
                        <div className="text-sm font-bold text-emerald-400">
                          {(
                            item.quantity * Number(item.priceAtUsage)
                          ).toFixed(2)}{" "}
                          PLN
                        </div>
                      </div>
                      {!isOrderFrozen && (
                        <Button
                          onClick={() => handleRemovePart(item.part.id)}
                          className="bg-red-500/10 hover:bg-red-500/20 text-red-500 rounded-full h-8 w-8 p-0 border border-red-500/20"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-zinc-500 text-center py-6 bg-zinc-900/30 rounded-xl border border-zinc-800/30">
                  Brak przypisanych części z magazynu do tego zlecenia.
                </div>
              )}

              {order.parts && order.parts.length > 0 && (
                <div className="flex justify-end p-4 mt-2">
                  <div className="text-right">
                    <div className="text-xs text-zinc-500 uppercase tracking-wider mb-1">
                      Suma części magazynowych
                    </div>
                    <div className="text-xl font-bold text-zinc-100">
                      {order.parts
                        .reduce(
                          (sum, p) => sum + Number(p.priceAtUsage) * p.quantity,
                          0,
                        )
                        .toFixed(2)}{" "}
                      PLN
                    </div>
                  </div>
                </div>
              )}
            </div>
          </GlassCard>
        </div>

        {/* Galeria Zdjęć */}
        <GlassCard className="flex flex-col gap-4 mt-6 lg:col-span-3">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
            <h2 className="text-xl font-bold text-zinc-100 flex items-center gap-2">
              <ImageIcon className="h-5 w-5 text-indigo-500" /> Zdjęcia /
              Dokumentacja
            </h2>
            <div className="relative">
              <input
                type="file"
                accept="image/*"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                onChange={handleFileUpload}
                disabled={isUploading}
              />
              <Button
                size="sm"
                className="bg-white/5 hover:bg-white/10 text-indigo-400 border border-indigo-500/20 rounded-full h-8 pointer-events-none"
              >
                {isUploading ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4 mr-2" />
                )}
                Wgraj Zdjęcie
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 mt-4">
            {attachments.length > 0 ? (
              attachments.map((att, idx) => {
                const isImage = Boolean(att.mimeType?.startsWith("image/"));
                const fileLabel =
                  att.originalFileName || att.fileName || "Załącznik";
                return (
                  <div
                    key={att.id || idx}
                    className="group relative aspect-square rounded-xl overflow-hidden border border-zinc-800 bg-zinc-900/50 hover:border-indigo-500/50 transition-colors flex items-center justify-center"
                  >
                    <AttachmentPreview
                      id={att.id}
                      alt={fileLabel}
                      isImage={isImage}
                    />
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-2">
                      <span className="text-[10px] text-zinc-300 truncate">
                        {fileLabel}
                      </span>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full py-12 text-center text-zinc-500 flex flex-col items-center">
                <ImageIcon className="w-12 h-12 mb-3 opacity-20" />
                <p>Brak załączonej dokumentacji zdjęciowej.</p>
                <p className="text-xs mt-1">
                  Kliknij &quot;Wgraj Zdjęcie&quot;, aby dodać pierwsze.
                </p>
              </div>
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}

function Activity(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

function AttachmentPreview({
  id,
  alt,
  isImage,
}: {
  id: string;
  alt: string;
  isImage: boolean;
}) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string;
    const fetchContent = async () => {
      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL || "/api"}/attachments/${id}/content`,
          {
            credentials: "include",
          },
        );
        if (res.ok) {
          const blob = await res.blob();
          objectUrl = URL.createObjectURL(blob);
          setSrc(objectUrl);
        }
      } catch (e) {
        console.error("Failed to load attachment content", e);
      }
    };
    void fetchContent();

    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  if (!src) {
    return <Loader2 className="w-6 h-6 animate-spin text-zinc-500" />;
  }

  if (isImage) {
    return <img src={src} alt={alt} className="w-full h-full object-cover" />;
  }

  return (
    <a
      href={src}
      download={alt}
      className="flex flex-col items-center justify-center text-zinc-400 hover:text-indigo-400"
    >
      <FileText className="w-10 h-10 mb-2" />
      <span className="text-xs">Pobierz dokument</span>
    </a>
  );
}
