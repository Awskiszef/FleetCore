"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { pl } from "date-fns/locale";
import {
  Loader2,
  AlertTriangle,
  CalendarDays,
  Truck,
  Database,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

const STATUS_META: Record<string, { label: string; color: string; bar: string }> = {
  NEW: { label: "Nowe", color: "text-orange-400 bg-orange-500/10", bar: "bg-orange-500" },
  WAITING: { label: "Oczekuje", color: "text-amber-400 bg-amber-500/10", bar: "bg-amber-500" },
  DIAGNOSING: { label: "Diagnoza", color: "text-blue-400 bg-blue-500/10", bar: "bg-blue-500" },
  REPAIRING: { label: "W naprawie", color: "text-indigo-400 bg-indigo-500/10", bar: "bg-indigo-500" },
  READY: { label: "Gotowe", color: "text-cyan-400 bg-cyan-500/10", bar: "bg-cyan-500" },
  COMPLETED: { label: "Zakończone", color: "text-emerald-400 bg-emerald-500/10", bar: "bg-emerald-500" },
  DELIVERED: { label: "Wydane", color: "text-green-400 bg-green-500/10", bar: "bg-green-500" },
  CANCELLED: { label: "Anulowane", color: "text-red-400 bg-red-500/10", bar: "bg-red-500" },
};

interface RevenueMonthBucket {
  key: string;
  label: string;
  revenue: number;
}

interface UpcomingAppointmentItem {
  id: string;
  title: string;
  startTime: string;
  bayName?: string | null;
  customer?: { fullName?: string | null } | null;
  vehicle?: { make?: string | null; model?: string | null } | null;
}

interface RecentActivityItem {
  id: string;
  title: string;
  customer: string;
  status: string;
  time: string;
}

interface LowStockPartItem {
  id: string;
  name: string;
  quantity: number;
  reservedQuantity: number;
  minQuantity: number;
}

interface DashboardStats {
  activeOrders?: number;
  vehiclesInShop?: number;
  newCustomers?: number;
  monthlyRevenue?: number;
  lowStockPartsCount?: number;
  lowStockParts?: LowStockPartItem[];
  activeSuppliersCount?: number;
  totalPartsCount?: number;
  ordersByStatus?: Record<string, number>;
  monthlyRevenueSeries?: RevenueMonthBucket[];
  upcomingAppointments?: UpcomingAppointmentItem[];
  recentActivity?: RecentActivityItem[];
}

interface VincarioBalancePayload {
  balance?: unknown;
  decode?: unknown;
}

const formatPLN = (val: number) =>
  `${new Intl.NumberFormat("pl-PL", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(val) || 0)} PLN`;

export default function Dashboard() {
  const { user } = useAuth();
  const isAdminOrOwner = user?.role === "ADMIN" || user?.role === "OWNER";

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [vincarioBalance, setVincarioBalance] = useState<VincarioBalancePayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const base = process.env.NEXT_PUBLIC_API_URL || "/api";
    const fetchAll = async () => {
      try {
        const res = await fetch(`${base}/dashboard/stats`);
        if (res.ok) {
          setStats(await res.json());
        }
        if (isAdminOrOwner) {
          const balRes = await fetch(`${base}/vehicles/vincario/balance`);
          if (balRes.ok) {
            setVincarioBalance(await balRes.json());
          }
        }
      } catch (e) {
        console.error("Failed to fetch dashboard stats", e);
      } finally {
        setIsLoading(false);
      }
    };
    fetchAll();
  }, [isAdminOrOwner]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const {
    activeOrders = 0,
    vehiclesInShop = 0,
    newCustomers = 0,
    monthlyRevenue = 0,
    lowStockPartsCount = 0,
    lowStockParts = [],
    activeSuppliersCount = 0,
    totalPartsCount = 0,
    ordersByStatus = {},
    monthlyRevenueSeries = [],
    upcomingAppointments = [],
    recentActivity = [],
  } = stats || {};

  const maxRevenue = Math.max(
    ...monthlyRevenueSeries.map((m) => Number(m.revenue) || 0),
    1,
  );
  const totalStatusOrders = Math.max(
    Object.values(ordersByStatus).reduce(
      (sum, c) => sum + (Number(c) || 0),
      0,
    ),
    1,
  );

  const balanceValue =
    vincarioBalance && typeof vincarioBalance === "object"
      ? vincarioBalance.balance ??
        vincarioBalance.decode ??
        null
      : null;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 max-w-7xl mx-auto">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-5 rounded-2xl border border-border bg-card shadow-sm hover:shadow-md transition-shadow">
          <h3 className="text-xs uppercase tracking-wider font-medium text-muted-foreground mb-2">
            Aktywne Zlecenia
          </h3>
          <div className="text-3xl font-bold">{activeOrders}</div>
          <p className="text-xs text-muted-foreground mt-1">W trakcie realizacji</p>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card shadow-sm hover:shadow-md transition-shadow">
          <h3 className="text-xs uppercase tracking-wider font-medium text-muted-foreground mb-2">
            Pojazdy w Warsztacie
          </h3>
          <div className="text-3xl font-bold">{vehiclesInShop}</div>
          <p className="text-xs text-muted-foreground mt-1">Unikalne pojazdy</p>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card shadow-sm hover:shadow-md transition-shadow">
          <h3 className="text-xs uppercase tracking-wider font-medium text-muted-foreground mb-2">
            Nowi Klienci
          </h3>
          <div className="text-3xl font-bold">{newCustomers}</div>
          <p className="text-xs text-muted-foreground mt-1">W tym miesiącu</p>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card shadow-sm hover:shadow-md transition-shadow">
          <h3 className="text-xs uppercase tracking-wider font-medium text-muted-foreground mb-2">
            Miesięczny Przychód
          </h3>
          <div className="text-2xl font-bold text-emerald-400">
            {formatPLN(monthlyRevenue)}
          </div>
          <p className="text-xs text-muted-foreground mt-1">Zakończone i wydane</p>
        </div>

        <Link
          href="/inventory"
          className={`p-5 rounded-2xl border shadow-sm hover:shadow-md transition-shadow block ${
            lowStockPartsCount > 0
              ? "border-red-500/40 bg-red-500/5"
              : "border-border bg-card"
          }`}
        >
          <h3 className="text-xs uppercase tracking-wider font-medium text-muted-foreground mb-2 flex items-center gap-1.5">
            {lowStockPartsCount > 0 && (
              <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
            )}
            Alerty Magazynu
          </h3>
          <div
            className={`text-3xl font-bold ${
              lowStockPartsCount > 0 ? "text-red-400" : "text-emerald-400"
            }`}
          >
            {lowStockPartsCount}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Z {totalPartsCount} pozycji • {activeSuppliersCount} dostawców
          </p>
        </Link>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-6 rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-base font-semibold flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
              Przychód z ostatnich 6 miesięcy
            </h3>
            <span className="text-xs text-zinc-500">PLN (zakończone i wydane)</span>
          </div>
          <div className="h-48 flex items-end justify-between gap-3">
            {monthlyRevenueSeries.map((bucket) => {
              const rev = Number(bucket.revenue) || 0;
              const pct = rev > 0 ? Math.max((rev / maxRevenue) * 100, 8) : 3;
              return (
                <div
                  key={bucket.key}
                  className="flex-1 flex flex-col items-center gap-2 h-full justify-end group"
                >
                  <div className="text-[11px] font-mono text-zinc-400 opacity-80 group-hover:opacity-100">
                    {rev > 0 ? `${Math.round(rev)}` : "0"}
                  </div>
                  <div className="w-full max-w-[48px] flex-1 flex items-end">
                    <div
                      className={`w-full rounded-t-lg transition-all duration-500 ${
                        rev > 0
                          ? "bg-gradient-to-t from-emerald-600/80 to-cyan-400/90"
                          : "bg-zinc-800/80"
                      }`}
                      style={{ height: `${pct}%` }}
                      title={`${bucket.label}: ${formatPLN(rev)}`}
                    />
                  </div>
                  <span className="text-xs text-zinc-400 font-medium">
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-6 rounded-2xl border border-border bg-card shadow-sm flex flex-col gap-3">
          <h3 className="text-base font-semibold mb-1">Zlecenia według statusu</h3>
          {Object.entries(STATUS_META).map(([status, meta]) => {
            const count = Number(ordersByStatus[status]) || 0;
            const widthPct = Math.round((count / totalStatusOrders) * 100);
            return (
              <div key={status} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-300">{meta.label}</span>
                  <span className="font-mono text-zinc-400">{count}</span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${meta.bar}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Lists Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Upcoming appointments */}
          <div className="p-6 rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-sky-400" />
                Najbliższe wizyty
              </h3>
              <Link
                href="/calendar"
                className="text-xs text-sky-400 hover:underline"
              >
                Otwórz terminarz →
              </Link>
            </div>
            {upcomingAppointments.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-4">
                Brak zaplanowanych wizyt.
              </div>
            ) : (
              <div className="space-y-2.5">
                {upcomingAppointments.map((appt) => (
                  <Link
                    key={appt.id}
                    href="/calendar"
                    className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/50 border border-zinc-800/60 hover:border-sky-500/40 transition-colors text-sm"
                  >
                    <div>
                      <div className="font-medium text-zinc-100">{appt.title}</div>
                      <div className="text-xs text-zinc-400">
                        {[
                          appt.customer?.fullName,
                          appt.vehicle
                            ? `${appt.vehicle.make || ""} ${appt.vehicle.model || ""}`.trim()
                            : "",
                          appt.bayName,
                        ]
                          .filter(Boolean)
                          .join(" • ")}
                      </div>
                    </div>
                    <div className="text-right text-xs text-sky-400 font-medium shrink-0">
                      <div>
                        {new Date(appt.startTime).toLocaleDateString("pl-PL")}
                      </div>
                      <div>
                        {new Date(appt.startTime).toLocaleTimeString("pl-PL", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Recent activity */}
          <div className="p-6 rounded-2xl border border-border bg-card shadow-sm">
            <h3 className="text-base font-semibold mb-4">Ostatnia Aktywność</h3>
            <div className="space-y-3">
              {recentActivity.length > 0 ? (
                recentActivity.map((item) => {
                  const meta = STATUS_META[item.status] || {
                    label: item.status,
                    color: "text-zinc-400 bg-zinc-800",
                    bar: "bg-zinc-500",
                  };
                  return (
                    <Link
                      href={`/orders/${item.id}`}
                      key={item.id}
                      className="flex items-center justify-between p-3.5 rounded-xl hover:bg-white/5 transition-colors border border-transparent hover:border-border"
                    >
                      <div>
                        <div className="font-medium text-sm">{item.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.customer}
                        </div>
                      </div>
                      <div className="flex flex-col items-end">
                        <div className={`text-xs px-2 py-0.5 rounded-full ${meta.color}`}>
                          {meta.label}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {formatDistanceToNow(new Date(item.time), {
                            addSuffix: true,
                            locale: pl,
                          })}
                        </div>
                      </div>
                    </Link>
                  );
                })
              ) : (
                <div className="text-muted-foreground text-center py-6 text-sm">
                  Brak aktywności
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          {/* Quick Actions */}
          <div className="p-6 rounded-2xl border border-border bg-card shadow-sm">
            <h3 className="text-base font-semibold mb-4">Szybkie Akcje</h3>
            <div className="space-y-2.5 text-sm">
              <Link
                href="/calendar"
                className="w-full px-4 py-2.5 rounded-xl border border-border hover:bg-primary hover:text-primary-foreground transition-all flex items-center justify-between"
              >
                <span className="font-medium">Umów Wizytę</span>
                <span>→</span>
              </Link>
              <Link
                href="/orders"
                className="w-full px-4 py-2.5 rounded-xl border border-border hover:bg-primary hover:text-primary-foreground transition-all flex items-center justify-between"
              >
                <span className="font-medium">Nowe Zlecenie Naprawy</span>
                <span>→</span>
              </Link>
              <Link
                href="/customers"
                className="w-full px-4 py-2.5 rounded-xl border border-border hover:bg-primary hover:text-primary-foreground transition-all flex items-center justify-between"
              >
                <span className="font-medium">Dodaj Klienta</span>
                <span>→</span>
              </Link>
              <Link
                href="/vehicles"
                className="w-full px-4 py-2.5 rounded-xl border border-border hover:bg-primary hover:text-primary-foreground transition-all flex items-center justify-between"
              >
                <span className="font-medium">Zarejestruj Pojazd</span>
                <span>→</span>
              </Link>
              <Link
                href="/suppliers"
                className="w-full px-4 py-2.5 rounded-xl border border-border hover:bg-primary hover:text-primary-foreground transition-all flex items-center justify-between"
              >
                <span className="font-medium flex items-center gap-2">
                  <Truck className="h-4 w-4" /> Dostawcy
                </span>
                <span>→</span>
              </Link>
            </div>
          </div>

          {/* Low stock widget */}
          {lowStockParts.length > 0 && (
            <div className="p-6 rounded-2xl border border-red-500/30 bg-red-500/5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-red-300 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" /> Braki w magazynie
                </h3>
                <Link
                  href="/inventory"
                  className="text-xs text-red-300 hover:underline"
                >
                  Uzupełnij
                </Link>
              </div>
              <div className="space-y-2 text-xs">
                {lowStockParts.map((p) => (
                  <div
                    key={p.id}
                    className="flex justify-between items-center py-1 border-b border-red-500/10 last:border-0"
                  >
                    <span className="text-zinc-200 truncate pr-2">{p.name}</span>
                    <span className="font-mono text-red-400 shrink-0">
                      {p.quantity - p.reservedQuantity}/{p.minQuantity}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Vincario Balance Widget (Admin/Owner) */}
          {isAdminOrOwner && (
            <div className="p-5 rounded-2xl border border-border bg-card shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200 mb-2">
                <Database className="h-4 w-4 text-cyan-400" />
                Dekoder VIN (Vincario 3.2)
              </div>
              {vincarioBalance ? (
                <div className="text-xs text-zinc-400 space-y-1">
                  {balanceValue !== null ? (
                    <div className="text-xl font-bold text-cyan-400">
                      {String(balanceValue)} kredytów
                    </div>
                  ) : (
                    <div className="font-mono text-[11px] text-emerald-400">
                      Połączono z API 3.2
                    </div>
                  )}
                  <div className="text-zinc-500">
                    Fallback: NHTSA vPIC + CEPiK aktywny
                  </div>
                </div>
              ) : (
                <div className="text-xs text-zinc-500">
                  Brak odczytu salda (działa fallback NHTSA + CEPiK).
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
