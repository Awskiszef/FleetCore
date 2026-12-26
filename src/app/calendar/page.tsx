"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Plus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Wrench,
  User,
  Car,
  Trash2,
  Edit,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import {
  Appointment,
  AppointmentStatus,
  Customer,
  Vehicle,
} from "@/types/models";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";

const STATUS_META: Record<
  AppointmentStatus,
  { label: string; badgeClass: string }
> = {
  SCHEDULED: {
    label: "Zaplanowana",
    badgeClass: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  },
  CONFIRMED: {
    label: "Potwierdzona",
    badgeClass: "bg-cyan-500/10 text-cyan-400 border-cyan-500/30",
  },
  IN_PROGRESS: {
    label: "W realizacji",
    badgeClass: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  },
  COMPLETED: {
    label: "Zakończona",
    badgeClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  },
  CANCELLED: {
    label: "Anulowana",
    badgeClass: "bg-red-500/10 text-red-400 border-red-500/30",
  },
  NO_SHOW: {
    label: "Nieobecność",
    badgeClass: "bg-zinc-500/10 text-zinc-400 border-zinc-500/30",
  },
};

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getStartOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export default function CalendarPage() {
  const router = useRouter();
  const { user } = useAuth();
  const canManage =
    user?.role === "OWNER" ||
    user?.role === "ADMIN" ||
    user?.role === "RECEPTIONIST";

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [mechanics, setMechanics] = useState<{ id: string; fullName: string }[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"week" | "list">("week");
  const [weekAnchor, setWeekAnchor] = useState(() => new Date());

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const defaultStart = useMemo(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return d;
  }, []);

  const [formData, setFormData] = useState({
    title: "",
    customerId: "",
    vehicleId: "",
    assignedMechanicId: "",
    bayName: "Stanowisko 1",
    startTime: toLocalDateTimeInput(defaultStart),
    endTime: toLocalDateTimeInput(
      new Date(defaultStart.getTime() + 60 * 60 * 1000),
    ),
    status: "SCHEDULED" as AppointmentStatus,
    notes: "",
  });

  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "/api";

  const fetchAppointments = async () => {
    try {
      const res = await fetch(`${baseUrl}/appointments`);
      if (res.ok) {
        setAppointments(await res.json());
      }
    } catch {
      toast.error("Nie udało się pobrać terminarza wizyt.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const [apptRes, cRes, vRes, mRes] = await Promise.all([
          fetch(`${baseUrl}/appointments`),
          apiClient.getCustomers({ limit: 100 }),
          apiClient.getVehicles({ limit: 100 }),
          fetch(`${baseUrl}/appointments/mechanics`),
        ]);
        if (!active) return;
        if (apptRes.ok) {
          setAppointments(await apptRes.json());
        }
        setCustomers(cRes.data);
        setVehicles(vRes.data);
        if (mRes.ok) {
          setMechanics(await mRes.json());
        }
      } catch {
        if (active) {
          toast.error("Nie udało się pobrać terminarza wizyt.");
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, [baseUrl]);

  const weekDays = useMemo(() => {
    const start = getStartOfWeek(weekAnchor);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [weekAnchor]);

  const filteredVehicles = useMemo(() => {
    if (!formData.customerId) return vehicles;
    return vehicles.filter((v) => v.customerId === formData.customerId);
  }, [formData.customerId, vehicles]);

  const openCreate = (presetDate?: Date) => {
    const start = presetDate ? new Date(presetDate) : new Date();
    if (presetDate) {
      start.setHours(9, 0, 0, 0);
    } else {
      start.setMinutes(0, 0, 0);
      start.setHours(start.getHours() + 1);
    }
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    setEditing(null);
    setFormData({
      title: "",
      customerId: "",
      vehicleId: "",
      assignedMechanicId: "",
      bayName: "Stanowisko 1",
      startTime: toLocalDateTimeInput(start),
      endTime: toLocalDateTimeInput(end),
      status: "SCHEDULED",
      notes: "",
    });
    setIsDialogOpen(true);
  };

  const openEdit = (appt: Appointment) => {
    setEditing(appt);
    setFormData({
      title: appt.title,
      customerId: appt.customerId || "",
      vehicleId: appt.vehicleId || "",
      assignedMechanicId: appt.assignedMechanicId || "",
      bayName: appt.bayName || "",
      startTime: toLocalDateTimeInput(new Date(appt.startTime)),
      endTime: toLocalDateTimeInput(new Date(appt.endTime)),
      status: appt.status,
      notes: appt.notes || "",
    });
    setIsDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      toast.error("Podaj tytuł / powód wizyty.");
      return;
    }
    setIsSubmitting(true);
    try {
      const payload = {
        title: formData.title.trim(),
        customerId: formData.customerId || null,
        vehicleId: formData.vehicleId || null,
        assignedMechanicId: formData.assignedMechanicId || null,
        bayName: formData.bayName.trim() || null,
        startTime: new Date(formData.startTime).toISOString(),
        endTime: new Date(formData.endTime).toISOString(),
        status: formData.status,
        notes: formData.notes.trim() || null,
      };
      const res = await fetch(
        editing
          ? `${baseUrl}/appointments/${editing.id}`
          : `${baseUrl}/appointments`,
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (res.ok) {
        toast.success(
          editing ? "Wizyta zaktualizowana." : "Wizyta dodana do terminarza.",
        );
        setIsDialogOpen(false);
        await fetchAppointments();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(
          Array.isArray(err.message)
            ? err.message.join(", ")
            : err.message || "Nie udało się zapisać wizyty.",
        );
      }
    } catch {
      toast.error("Błąd połączenia.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Czy na pewno chcesz usunąć tę wizytę?")) return;
    try {
      const res = await fetch(`${baseUrl}/appointments/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast.success("Wizyta usunięta.");
        setIsDialogOpen(false);
        await fetchAppointments();
      } else {
        toast.error("Nie udało się usunąć wizyty.");
      }
    } catch {
      toast.error("Błąd połączenia.");
    }
  };

  const handleConvertToOrder = async (appt: Appointment) => {
    try {
      const res = await fetch(
        `${baseUrl}/appointments/${appt.id}/convert-to-order`,
        { method: "POST" },
      );
      if (res.ok) {
        const order = await res.json();
        toast.success("Utworzono zlecenie naprawy z wizyty!");
        await fetchAppointments();
        router.push(`/orders/${order.id}`);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.message || "Nie udało się utworzyć zlecenia.");
      }
    } catch {
      toast.error("Błąd połączenia.");
    }
  };

  const shiftWeek = (delta: number) => {
    const d = new Date(weekAnchor);
    d.setDate(d.getDate() + delta * 7);
    setWeekAnchor(d);
  };

  const weekLabel = `${weekDays[0].toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "short",
  })} – ${weekDays[6].toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })}`;

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto w-full animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-sky-400 to-indigo-500 flex items-center gap-3">
            <CalendarDays className="h-8 w-8 text-sky-400" />
            Terminarz Wizyt
          </h1>
          <p className="text-zinc-400 mt-1">
            Planowanie przyjęć, stanowisk warsztatowych i pracy mechaników.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-zinc-900 border border-zinc-800 rounded-full p-1 flex text-xs">
            <button
              onClick={() => setViewMode("week")}
              className={`px-3 py-1.5 rounded-full transition-colors ${
                viewMode === "week"
                  ? "bg-sky-500/20 text-sky-300 font-medium"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Tydzień
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={`px-3 py-1.5 rounded-full transition-colors ${
                viewMode === "list"
                  ? "bg-sky-500/20 text-sky-300 font-medium"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Lista
            </button>
          </div>
          {canManage && (
            <Button
              onClick={() => openCreate()}
              className="bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white rounded-full px-5"
            >
              <Plus className="w-4 h-4 mr-2" /> Nowa Wizyta
            </Button>
          )}
        </div>
      </div>

      {viewMode === "week" && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-900/60 border border-zinc-800 rounded-xl px-3 sm:px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => shiftWeek(-1)}
              className="h-8 w-8 text-zinc-400 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              onClick={() => setWeekAnchor(new Date())}
              className="h-8 text-xs border-zinc-700 text-zinc-300"
            >
              Dzisiaj
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => shiftWeek(1)}
              className="h-8 w-8 text-zinc-400 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <div className="text-sm font-semibold text-zinc-200">{weekLabel}</div>
        </div>
      )}

      {isLoading ? (
        <div className="text-center py-12 text-zinc-500 animate-pulse">
          Ładowanie terminarza...
        </div>
      ) : viewMode === "week" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const isToday =
              day.toDateString() === new Date().toDateString();
            const dayAppointments = appointments.filter((a) => {
              const d = new Date(a.startTime);
              return d.toDateString() === day.toDateString();
            });

            return (
              <div
                key={day.toISOString()}
                className={`rounded-xl border p-3 flex flex-col gap-2 min-h-[220px] ${
                  isToday
                    ? "bg-sky-500/5 border-sky-500/40"
                    : "bg-zinc-900/40 border-zinc-800/80"
                }`}
              >
                <div className="flex items-center justify-between border-b border-zinc-800/60 pb-2">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                      {day.toLocaleDateString("pl-PL", { weekday: "short" })}
                    </div>
                    <div
                      className={`text-sm font-bold ${
                        isToday ? "text-sky-400" : "text-zinc-200"
                      }`}
                    >
                      {day.toLocaleDateString("pl-PL", {
                        day: "2-digit",
                        month: "2-digit",
                      })}
                    </div>
                  </div>
                  {canManage && (
                    <button
                      onClick={() => openCreate(day)}
                      className="h-6 w-6 rounded-md bg-zinc-800/80 hover:bg-sky-500/20 text-zinc-400 hover:text-sky-400 flex items-center justify-center transition-colors"
                      title="Dodaj wizytę tego dnia"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {dayAppointments.length === 0 ? (
                  <div className="text-xs text-zinc-600 text-center my-auto py-4">
                    Brak wizyt
                  </div>
                ) : (
                  dayAppointments.map((a) => {
                    const meta = STATUS_META[a.status] || STATUS_META.SCHEDULED;
                    return (
                      <div
                        key={a.id}
                        onClick={() => canManage && openEdit(a)}
                        className={`rounded-lg border p-2.5 text-xs space-y-1 bg-zinc-950/70 transition-colors ${
                          canManage ? "cursor-pointer hover:border-sky-500/50" : ""
                        } border-zinc-800`}
                      >
                        <div className="flex items-center justify-between gap-1 text-sky-400 font-semibold">
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {new Date(a.startTime).toLocaleTimeString("pl-PL", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          {a.bayName && (
                            <span className="text-[10px] text-zinc-500 truncate">
                              {a.bayName}
                            </span>
                          )}
                        </div>
                        <div className="font-medium text-zinc-100 leading-snug">
                          {a.title}
                        </div>
                        {a.vehicle && (
                          <div className="text-zinc-400 truncate">
                            {a.vehicle.make} {a.vehicle.model}{" "}
                            {a.vehicle.licensePlate
                              ? `(${a.vehicle.licensePlate})`
                              : ""}
                          </div>
                        )}
                        <div className="pt-1 flex items-center justify-between gap-1">
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          {a.repairOrderId && (
                            <Link
                              href={`/orders/${a.repairOrderId}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-[10px] text-emerald-400 hover:underline"
                            >
                              Zlecenie →
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <GlassCard className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-zinc-900/80 text-zinc-400 uppercase text-xs font-semibold">
                <tr>
                  <th className="px-6 py-4">Data / Godzina</th>
                  <th className="px-6 py-4">Wizyta</th>
                  <th className="px-6 py-4">Klient / Pojazd</th>
                  <th className="px-6 py-4">Mechanik / Stanowisko</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Akcje</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {appointments.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-10 text-center text-zinc-500"
                    >
                      Brak zaplanowanych wizyt.
                    </td>
                  </tr>
                ) : (
                  appointments.map((a) => {
                    const meta = STATUS_META[a.status] || STATUS_META.SCHEDULED;
                    return (
                      <tr
                        key={a.id}
                        className="hover:bg-zinc-900/40 transition-colors"
                      >
                        <td className="px-6 py-4 text-zinc-200 font-medium">
                          {new Date(a.startTime).toLocaleDateString("pl-PL")}{" "}
                          <span className="text-sky-400">
                            {new Date(a.startTime).toLocaleTimeString("pl-PL", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-zinc-100 font-semibold">
                          {a.title}
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-zinc-200 flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 text-zinc-500" />
                            {a.customer?.fullName || "—"}
                          </div>
                          {a.vehicle && (
                            <div className="text-xs text-zinc-400 flex items-center gap-1.5 mt-0.5">
                              <Car className="h-3.5 w-3.5 text-zinc-500" />
                              {a.vehicle.make} {a.vehicle.model}{" "}
                              {a.vehicle.licensePlate}
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-4 text-xs text-zinc-400">
                          <div>{a.assignedMechanic?.fullName || "Nieprzypisano"}</div>
                          <div className="text-zinc-500">{a.bayName || "—"}</div>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`px-2.5 py-1 rounded-full border text-xs ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex justify-end gap-2">
                            {a.repairOrderId ? (
                              <Link
                                href={`/orders/${a.repairOrderId}`}
                                className="inline-flex items-center text-xs px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                Zlecenie
                              </Link>
                            ) : (
                              canManage &&
                              a.customerId &&
                              a.vehicleId && (
                                <Button
                                  size="sm"
                                  onClick={() => handleConvertToOrder(a)}
                                  className="h-8 text-xs bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 border border-emerald-500/30 rounded-full"
                                >
                                  <Wrench className="h-3.5 w-3.5 mr-1" />
                                  Utwórz zlecenie
                                </Button>
                              )
                            )}
                            {canManage && (
                              <>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  onClick={() => openEdit(a)}
                                  className="h-8 w-8 text-zinc-400 hover:text-sky-400"
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  onClick={() => handleDelete(a.id)}
                                  className="h-8 w-8 text-zinc-400 hover:text-red-400"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-100 sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="text-xl text-sky-400">
              {editing ? "Szczegóły wizyty" : "Nowa wizyta"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label>Powód / Tytuł wizyty *</Label>
              <Input
                value={formData.title}
                onChange={(e) =>
                  setFormData({ ...formData, title: e.target.value })
                }
                placeholder="np. Przegląd okresowy + wymiana oleju"
                className="bg-zinc-900 border-zinc-800"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Początek *</Label>
                <Input
                  type="datetime-local"
                  value={formData.startTime}
                  onChange={(e) =>
                    setFormData({ ...formData, startTime: e.target.value })
                  }
                  className="bg-zinc-900 border-zinc-800"
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label>Koniec *</Label>
                <Input
                  type="datetime-local"
                  value={formData.endTime}
                  onChange={(e) =>
                    setFormData({ ...formData, endTime: e.target.value })
                  }
                  className="bg-zinc-900 border-zinc-800"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Klient</Label>
                <select
                  value={formData.customerId}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      customerId: e.target.value,
                      vehicleId: "",
                    })
                  }
                  className="flex h-9 w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100"
                >
                  <option value="">-- Brak --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2">
                <Label>Pojazd</Label>
                <select
                  value={formData.vehicleId}
                  onChange={(e) =>
                    setFormData({ ...formData, vehicleId: e.target.value })
                  }
                  className="flex h-9 w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100"
                >
                  <option value="">-- Brak --</option>
                  {filteredVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.make} {v.model}{" "}
                      {v.licensePlate ? `(${v.licensePlate})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="grid gap-2">
                <Label>Mechanik</Label>
                <select
                  value={formData.assignedMechanicId}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      assignedMechanicId: e.target.value,
                    })
                  }
                  className="flex h-9 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 text-sm text-zinc-100"
                >
                  <option value="">-- Brak --</option>
                  {mechanics.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2">
                <Label>Stanowisko</Label>
                <Input
                  value={formData.bayName}
                  onChange={(e) =>
                    setFormData({ ...formData, bayName: e.target.value })
                  }
                  placeholder="np. Podnośnik 1"
                  className="bg-zinc-900 border-zinc-800"
                />
              </div>
              <div className="grid gap-2">
                <Label>Status</Label>
                <select
                  value={formData.status}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      status: e.target.value as AppointmentStatus,
                    })
                  }
                  className="flex h-9 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 text-sm text-zinc-100"
                >
                  {Object.entries(STATUS_META).map(([val, meta]) => (
                    <option key={val} value={val}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-2">
              <Label>Notatki</Label>
              <textarea
                value={formData.notes}
                onChange={(e) =>
                  setFormData({ ...formData, notes: e.target.value })
                }
                rows={2}
                className="bg-zinc-900 border border-zinc-800 rounded-md p-2.5 text-sm text-zinc-100"
              />
            </div>

            {editing && editing.repairOrderId ? (
              <Link
                href={`/orders/${editing.repairOrderId}`}
                className="flex items-center justify-between p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm hover:bg-emerald-500/20"
              >
                <span>Powiązane zlecenie naprawy</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              editing &&
              editing.customerId &&
              editing.vehicleId && (
                <Button
                  type="button"
                  onClick={() => handleConvertToOrder(editing)}
                  className="bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 border border-emerald-500/30"
                >
                  <Wrench className="h-4 w-4 mr-2" />
                  Przekształć wizytę w zlecenie naprawy
                </Button>
              )
            )}

            <DialogFooter className="flex items-center justify-between sm:justify-between">
              <div>
                {editing && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => handleDelete(editing.id)}
                    className="text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-4 w-4 mr-1.5" /> Usuń
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <DialogClose className="inline-flex h-9 items-center justify-center rounded-lg border border-zinc-700 px-4 text-sm text-zinc-300 hover:bg-zinc-800">
                  Anuluj
                </DialogClose>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-sky-600 hover:bg-sky-500 text-white"
                >
                  {isSubmitting ? "Zapisywanie..." : "Zapisz"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
