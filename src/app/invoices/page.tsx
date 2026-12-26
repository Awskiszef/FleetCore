"use client";

import { useEffect, useState } from "react";
import { Receipt, ChevronLeft, ChevronRight, Download, FileText, Loader2 } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { downloadAuthenticatedFile } from "@/lib/download-auth-file";

interface InvoiceRow {
  infaktInvoice: {
    id: number;
    number?: string;
    invoice_date: string;
    client_company_name?: string;
    gross_price: number;
    status: string;
  };
  repairOrder: {
    id: string;
  };
}

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [currentDate, setCurrentDate] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    const loadInvoices = async () => {
      try {
        const year = currentDate.getFullYear();
        const month = currentDate.getMonth() + 1;
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL || "/api"}/repair-orders/invoices/list?year=${year}&month=${month}`,
        );
        if (!active) return;
        if (res.ok) {
          const data = (await res.json()) as InvoiceRow[];
          setInvoices(data);
        } else {
          setInvoices([]);
          const err = await res.json().catch(() => ({}));
          toast.error(
            err?.message || "Nie udało się pobrać faktur z inFakt.",
            { id: "invoices-fetch-error" },
          );
        }
      } catch (error) {
        console.error("Failed to fetch invoices", error);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void loadInvoices();
    return () => {
      active = false;
    };
  }, [currentDate]);

  const handleDownloadInvoice = async (orderId: string) => {
    setDownloadingId(orderId);
    toast.info("Pobieranie faktury z inFakt...", { id: "dl-inv" });
    try {
      await downloadAuthenticatedFile(
        `${process.env.NEXT_PUBLIC_API_URL || "/api"}/repair-orders/${orderId}/invoice-pdf`,
        `Faktura_${orderId.substring(0, 8)}.pdf`,
      );
      toast.success("Faktura została pobrana.", { id: "dl-inv" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Błąd pobierania pliku PDF.", { id: "dl-inv" });
    } finally {
      setDownloadingId(null);
    }
  };

  const handlePrevMonth = () => {
    setIsLoading(true);
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setIsLoading(true);
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const monthNames = [
    "Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec",
    "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"
  ];

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'paid':
        return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Opłacona</span>;
      case 'printed':
      case 'sent':
        return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">Wystawiona</span>;
      case 'draft':
      default:
        return <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-zinc-500/10 text-zinc-400 border border-zinc-500/20">Szkic</span>;
    }
  };

  return (
    <div className="flex flex-col gap-6 sm:gap-8 p-1 sm:p-2 md:p-4 max-w-7xl mx-auto w-full animate-in fade-in slide-in-from-bottom-8 duration-700">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-purple-600 flex items-center gap-3">
            <Receipt className="w-8 h-8 sm:w-10 sm:h-10 text-indigo-500 shrink-0" />
            Faktury
          </h1>
          <p className="text-zinc-400 mt-2 text-base sm:text-lg">Przeglądaj faktury wystawione bezpośrednio przez warsztat (integracja inFakt).</p>
        </div>

        <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-4 w-full sm:w-auto bg-zinc-900/80 border border-zinc-800 rounded-full p-1.5 shadow-inner">
          <Button variant="ghost" size="icon" onClick={handlePrevMonth} className="rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 shrink-0">
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <span className="font-bold text-zinc-100 min-w-0 flex-1 sm:flex-none sm:min-w-[140px] text-center">
            {monthNames[currentDate.getMonth()]} {currentDate.getFullYear()}
          </span>
          <Button variant="ghost" size="icon" onClick={handleNextMonth} className="rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 shrink-0">
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>
      </div>

      <GlassCard className="p-0 overflow-hidden">
        <div className="p-6 border-b border-zinc-800/80 flex items-center justify-between bg-zinc-900/20">
          <h2 className="text-xl font-bold text-zinc-100 flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-500" /> Lista dokumentów
          </h2>
          <div className="text-sm text-zinc-400">Znaleziono: <span className="font-bold text-zinc-200">{invoices.length}</span></div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800/80 text-zinc-400 text-xs uppercase tracking-wider bg-zinc-950/40">
                <th className="px-6 py-4 font-medium">Numer / Data</th>
                <th className="px-6 py-4 font-medium">Klient</th>
                <th className="px-6 py-4 font-medium text-right">Kwota Brutto</th>
                <th className="px-6 py-4 font-medium text-center">Status</th>
                <th className="px-6 py-4 font-medium text-right">Akcje</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-zinc-500">
                    <div className="animate-pulse">Ładowanie faktur...</div>
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-zinc-500">
                    Brak wygenerowanych faktur w tym miesiącu.
                  </td>
                </tr>
              ) : (
                invoices.map((invData) => {
                  const inv = invData.infaktInvoice;
                  const order = invData.repairOrder;
                  return (
                    <tr key={inv.id} className="border-b border-zinc-800/50 hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-bold text-zinc-200">{inv.number || `Szkic (${inv.id})`}</div>
                        <div className="text-xs text-zinc-500 mt-1">{inv.invoice_date}</div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-medium text-zinc-300">{inv.client_company_name}</div>
                        <a href={`/orders/${order.id}`} className="text-xs text-indigo-400 hover:underline mt-1 block">
                          Zlecenie #{order.id.substring(0, 8)}
                        </a>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="font-bold text-emerald-400">
                          {new Intl.NumberFormat("pl-PL", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          }).format(inv.gross_price / 100)}{" "}
                          PLN
                        </div>
                      </td>
                      <td className="px-6 py-4 text-center">
                        {getStatusBadge(inv.status)}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <Button
                          onClick={() => handleDownloadInvoice(order.id)}
                          disabled={downloadingId === order.id}
                          className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-full px-3 py-1.5 h-8 inline-flex items-center justify-center text-xs font-medium transition-colors border border-zinc-700"
                        >
                          {downloadingId === order.id ? <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> : <Download className="mr-1.5 h-3 w-3" />} PDF
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
