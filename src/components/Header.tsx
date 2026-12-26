"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  LogOut,
  Menu,
  Search,
  Users,
  Car,
  Wrench,
  Package,
  Truck,
  CalendarDays,
  Loader2,
} from "lucide-react";

interface SearchResults {
  customers: Array<{ id: string; fullName: string; companyName?: string | null; nip?: string | null }>;
  vehicles: Array<{ id: string; make?: string | null; model?: string | null; licensePlate?: string | null; vin?: string | null }>;
  orders: Array<{ id: string; status: string; reportedIssue: string; vehicle?: { make?: string | null; model?: string | null; licensePlate?: string | null } | null; customer?: { fullName: string } | null }>;
  parts: Array<{ id: string; name: string; oemNumber?: string | null; quantity: number; reservedQuantity: number }>;
  suppliers: Array<{ id: string; name: string; nip?: string | null }>;
  appointments: Array<{ id: string; title: string; startTime: string; bayName?: string | null }>;
}

const EMPTY_RESULTS: SearchResults = {
  customers: [],
  vehicles: [],
  orders: [],
  parts: [],
  suppliers: [],
  appointments: [],
};

interface HeaderProps {
  onMenuClick?: () => void;
}

export function Header({ onMenuClick }: HeaderProps) {
  const { user, logout } = useAuth();
  const router = useRouter();

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!isSearchOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    const timeout = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL || "/api"}/search?q=${encodeURIComponent(trimmed)}`,
        );
        if (res.ok) {
          setResults(await res.json());
        }
      } catch {
        // silent
      } finally {
        setIsSearching(false);
      }
    }, 220);

    return () => clearTimeout(timeout);
  }, [query, isSearchOpen]);

  const effectiveResults =
    query.trim().length < 2 ? EMPTY_RESULTS : results;

  const navigate = (href: string) => {
    setIsSearchOpen(false);
    setQuery("");
    setResults(EMPTY_RESULTS);
    router.push(href);
  };

  const totalFound =
    effectiveResults.customers.length +
    effectiveResults.vehicles.length +
    effectiveResults.orders.length +
    effectiveResults.parts.length +
    effectiveResults.suppliers.length +
    effectiveResults.appointments.length;

  return (
    <>
      <header className="h-16 border-b border-border flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-4 md:px-8 bg-background/50 backdrop-blur-md shrink-0 min-w-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {onMenuClick && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onMenuClick}
              className="md:hidden text-zinc-300 hover:bg-white/10"
              aria-label="Otwórz menu"
            >
              <Menu className="w-5 h-5" />
            </Button>
          )}
          <div className="font-medium text-base md:text-lg hidden sm:block">
            Panel Zarządzania
          </div>
        </div>

        {user && (
          <div className="flex items-center gap-2 md:gap-4">
            <button
              onClick={() => setIsSearchOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-900/70 border border-zinc-800 hover:border-zinc-600 text-zinc-400 hover:text-zinc-200 text-xs transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Szukaj w systemie...</span>
              <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[10px] rounded bg-zinc-800 text-zinc-400 border border-zinc-700 font-mono">
                ⌘K
              </kbd>
            </button>

            <div className="hidden sm:flex flex-col items-end">
              <span className="text-sm font-medium text-zinc-100">
                {user.fullName || user.email}
              </span>
              <span className="text-xs text-cyan-400 font-semibold">
                {user.role}
              </span>
            </div>
            <div className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-cyan-500/20 border border-cyan-500/50 flex items-center justify-center text-cyan-400 font-bold uppercase text-sm">
              {(user.fullName || user.email || "?").charAt(0)}
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={logout}
              title="Wyloguj się"
              className="text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
            >
              <LogOut className="w-5 h-5" />
            </Button>
          </div>
        )}
      </header>

      <Dialog open={isSearchOpen} onOpenChange={setIsSearchOpen}>
        <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-100 sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <Search className="h-4 w-4 text-cyan-400" />
              Wyszukiwarka globalna FleetCore
            </DialogTitle>
          </DialogHeader>
          <div className="relative">
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Wpisz nazwisko, NIP, nr rej., VIN, część lub wizytę..."
              className="bg-zinc-900 border-zinc-800 text-zinc-100 pr-10"
            />
            {isSearching && (
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400 absolute right-3 top-1/2 -translate-y-1/2" />
            )}
          </div>

          <div className="max-h-[55vh] overflow-y-auto space-y-4 mt-1">
            {query.trim().length < 2 ? (
              <div className="text-xs text-zinc-500 text-center py-6">
                Wpisz co najmniej 2 znaki, aby przeszukać cały system.
              </div>
            ) : !isSearching && totalFound === 0 ? (
              <div className="text-sm text-zinc-500 text-center py-6">
                Brak wyników dla „{query}”.
              </div>
            ) : (
              <>
                {effectiveResults.customers.length > 0 && (
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" /> Klienci
                    </div>
                    <div className="space-y-1">
                      {effectiveResults.customers.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => navigate(`/customers/${c.id}`)}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-zinc-900 flex justify-between items-center text-sm"
                        >
                          <span className="font-medium text-zinc-100">
                            {c.companyName || c.fullName}
                          </span>
                          <span className="text-xs text-zinc-500 font-mono">
                            {c.nip || c.fullName}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {effectiveResults.vehicles.length > 0 && (
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 flex items-center gap-1.5">
                      <Car className="h-3.5 w-3.5" /> Pojazdy
                    </div>
                    <div className="space-y-1">
                      {effectiveResults.vehicles.map((v) => (
                        <button
                          key={v.id}
                          onClick={() => navigate(`/vehicles/${v.id}`)}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-zinc-900 flex justify-between items-center text-sm"
                        >
                          <span className="font-medium text-zinc-100">
                            {v.make} {v.model}
                          </span>
                          <span className="text-xs text-zinc-500 font-mono">
                            {v.licensePlate || v.vin}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {effectiveResults.orders.length > 0 && (
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5" /> Zlecenia naprawy
                    </div>
                    <div className="space-y-1">
                      {effectiveResults.orders.map((o) => (
                        <button
                          key={o.id}
                          onClick={() => navigate(`/orders/${o.id}`)}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-zinc-900 flex justify-between items-center text-sm"
                        >
                          <span className="text-zinc-100 truncate pr-2">
                            #{o.id.substring(0, 8).toUpperCase()} —{" "}
                            {o.vehicle?.make} {o.vehicle?.model} ({o.customer?.fullName})
                          </span>
                          <span className="text-xs text-cyan-400 shrink-0">
                            {o.status}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {effectiveResults.parts.length > 0 && (
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5" /> Części w magazynie
                    </div>
                    <div className="space-y-1">
                      {effectiveResults.parts.map((p) => (
                        <button
                          key={p.id}
                          onClick={() =>
                            navigate(
                              `/inventory?search=${encodeURIComponent(p.name)}`,
                            )
                          }
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-zinc-900 flex justify-between items-center text-sm"
                        >
                          <span className="text-zinc-100">{p.name}</span>
                          <span className="text-xs text-emerald-400">
                            dost.: {p.quantity - p.reservedQuantity} szt.
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {effectiveResults.suppliers.length > 0 && (
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5" /> Dostawcy
                    </div>
                    <div className="space-y-1">
                      {effectiveResults.suppliers.map((s) => (
                        <button
                          key={s.id}
                          onClick={() =>
                            navigate(
                              `/suppliers?search=${encodeURIComponent(s.name)}`,
                            )
                          }
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-zinc-900 flex justify-between items-center text-sm"
                        >
                          <span className="text-zinc-100">{s.name}</span>
                          <span className="text-xs text-zinc-500 font-mono">
                            {s.nip || ""}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {effectiveResults.appointments.length > 0 && (
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5" /> Wizyty w terminarzu
                    </div>
                    <div className="space-y-1">
                      {effectiveResults.appointments.map((a) => (
                        <button
                          key={a.id}
                          onClick={() => navigate("/calendar")}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-zinc-900 flex justify-between items-center text-sm"
                        >
                          <span className="text-zinc-100">{a.title}</span>
                          <span className="text-xs text-sky-400">
                            {new Date(a.startTime).toLocaleDateString("pl-PL")}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
