"use client";

import { useEffect, useState } from "react";
import { ShieldAlert, Search, History, ChevronDown, ChevronUp } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Input } from "@/components/ui/input";
import { PaginationControls } from "@/components/ui/pagination-controls";
import { AuditLogEntry } from "@/types/models";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export default function AuditLogsPage() {
  const { user } = useAuth();
  const isAdminOrOwner = user?.role === "ADMIN" || user?.role === "OWNER";

  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchLogs = async () => {
    if (!isAdminOrOwner) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "25",
      });
      if (search.trim()) params.set("search", search.trim());
      if (entityFilter) params.set("entity", entityFilter);

      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "/api"}/audit-logs?${params.toString()}`,
      );
      if (res.ok) {
        const data = await res.json();
        setLogs(data.data || []);
        setTotalPages(data.totalPages || 1);
      } else {
        toast.error("Nie udało się pobrać dziennika audytu.");
      }
    } catch {
      toast.error("Błąd połączenia z serwerem.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => fetchLogs());
  }, [page, entityFilter, isAdminOrOwner]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (page === 1) fetchLogs();
      else setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  if (!isAdminOrOwner) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <GlassCard className="p-8 text-center max-w-md border-red-500/20">
          <ShieldAlert className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-white mb-2">Brak dostępu</h2>
          <p className="text-zinc-400">
            Dziennik audytu jest dostępny wyłącznie dla Administratora i Właściciela.
          </p>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto w-full animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-violet-400 to-fuchsia-500 flex items-center gap-3">
          <History className="h-8 w-8 text-violet-400" />
          Dziennik Audytu
        </h1>
        <p className="text-zinc-400 mt-1">
          Pełna historia wrażliwych operacji w systemie (ustawienia, stany magazynowe, faktury, kosztorysy, wizyty).
        </p>
      </div>

      <GlassCard className="flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj po akcji, encji lub ID..."
              className="pl-9 bg-zinc-900/50 border-zinc-800"
            />
          </div>
          <select
            value={entityFilter}
            onChange={(e) => {
              setEntityFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-200"
          >
            <option value="">Wszystkie moduły</option>
            <option value="Setting">Ustawienia</option>
            <option value="Part">Magazyn (Part)</option>
            <option value="RepairOrder">Zlecenia (RepairOrder)</option>
            <option value="Estimate">Kosztorysy (Estimate)</option>
            <option value="VehicleIntake">Protokoły (VehicleIntake)</option>
            <option value="Appointment">Terminarz (Appointment)</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-zinc-800/50">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-900/80 text-zinc-400 uppercase text-xs font-semibold">
              <tr>
                <th className="px-4 py-3">Data</th>
                <th className="px-4 py-3">Użytkownik</th>
                <th className="px-4 py-3">Akcja</th>
                <th className="px-4 py-3">Moduł / ID</th>
                <th className="px-4 py-3 text-right">Szczegóły</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/50">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-zinc-500">
                    Ładowanie logów...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-zinc-500">
                    Brak wpisów w dzienniku audytu.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const isOpen = expandedId === log.id;
                  const hasDiff = Boolean(log.oldValues || log.newValues);
                  return (
                    <>
                      <tr
                        key={log.id}
                        className="hover:bg-zinc-900/40 transition-colors"
                      >
                        <td className="px-4 py-3 whitespace-nowrap text-zinc-400 text-xs">
                          {new Date(log.createdAt).toLocaleString("pl-PL")}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-zinc-200 font-medium text-xs">
                            {log.user?.fullName || "System"}
                          </div>
                          {log.user?.email && (
                            <div className="text-[11px] text-zinc-500">
                              {log.user.email}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-mono text-xs px-2 py-0.5 rounded bg-violet-500/10 text-violet-300 border border-violet-500/20">
                            {log.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-zinc-300">
                          <span className="font-medium">{log.entity}</span>
                          {log.entityId && (
                            <span className="ml-2 font-mono text-zinc-500">
                              #{log.entityId.substring(0, 8)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {hasDiff && (
                            <button
                              onClick={() =>
                                setExpandedId(isOpen ? null : log.id)
                              }
                              className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
                            >
                              {isOpen ? (
                                <>
                                  Ukryj <ChevronUp className="h-3.5 w-3.5" />
                                </>
                              ) : (
                                <>
                                  Podgląd <ChevronDown className="h-3.5 w-3.5" />
                                </>
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                      {isOpen && hasDiff && (
                        <tr key={`${log.id}-diff`} className="bg-zinc-950/80">
                          <td colSpan={5} className="px-4 py-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                              <div>
                                <div className="text-zinc-500 mb-1 uppercase font-semibold">
                                  Przed zmianą
                                </div>
                                <pre className="p-2.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 overflow-x-auto max-h-48">
                                  {JSON.stringify(log.oldValues ?? {}, null, 2)}
                                </pre>
                              </div>
                              <div>
                                <div className="text-zinc-500 mb-1 uppercase font-semibold">
                                  Po zmianie
                                </div>
                                <pre className="p-2.5 rounded bg-zinc-900 border border-zinc-800 text-emerald-300 overflow-x-auto max-h-48">
                                  {JSON.stringify(log.newValues ?? {}, null, 2)}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <PaginationControls
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
        />
      </GlassCard>
    </div>
  );
}
