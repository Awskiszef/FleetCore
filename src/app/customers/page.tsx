"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search, User, Phone, Mail, Car } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomerDialog } from "@/components/CustomerDialog";
import { toast } from "sonner";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { PaginationControls } from "@/components/ui/pagination-controls";
import { apiClient } from "@/lib/api-client";
import { useAuth } from "@/contexts/AuthContext";

import type { Customer, Vehicle } from "@/types/models";

export type CustomerWithVehicles = Customer & {
  vehicles?: Vehicle[];
};

export default function CustomersPage() {
  const [customers, setCustomers] = useState<CustomerWithVehicles[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);

  const { user } = useAuth();
  const canAddCustomer = user?.role === 'ADMIN' || user?.role === 'OWNER' || user?.role === 'RECEPTIONIST';

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");

  // Add Customer Form State
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const fetchCustomers = async () => {
    try {
      const page = Number(searchParams.get("page")) || 1;
      const search = searchParams.get("search") || "";
      const result = await apiClient.getCustomers({ page, limit: 20, search });
      setCustomers(result.data as CustomerWithVehicles[]);
      setPagination({ page: result.page, limit: result.limit, totalPages: result.totalPages });
    } catch {
      toast.error("Nie udało się pobrać bazy klientów.");
      setCustomers([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const loadCustomers = async () => {
      try {
        const page = Number(searchParams.get("page")) || 1;
        const search = searchParams.get("search") || "";
        const result = await apiClient.getCustomers({ page, limit: 20, search });
        if (!active) return;
        setCustomers(result.data as CustomerWithVehicles[]);
        setPagination({ page: result.page, limit: result.limit, totalPages: result.totalPages });
      } catch {
        if (!active) return;
        toast.error("Nie udało się pobrać bazy klientów.");
        setCustomers([]);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void loadCustomers();
    return () => {
      active = false;
    };
  }, [searchParams]);

  const handleSearchChange = (val: string) => {
    setSearchTerm(val);
    const params = new URLSearchParams(searchParams);
    if (val) {
      params.set("search", val);
    } else {
      params.delete("search");
    }
    params.set("page", "1"); // reset to page 1 on search
    router.replace(`${pathname}?${params.toString()}`);
  };

  const handlePageChange = (newPage: number) => {
    const params = new URLSearchParams(searchParams);
    params.set("page", newPage.toString());
    router.replace(`${pathname}?${params.toString()}`);
  };

  return (
    <div className="flex flex-col gap-6 sm:gap-8 p-1 sm:p-2 md:p-4 max-w-7xl mx-auto w-full animate-in fade-in slide-in-from-bottom-8 duration-700">

      {/* Header Section */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-blue-600">
            Klienci
          </h1>
          <p className="text-zinc-400 mt-2 text-lg">Zarządzaj bazą klientów Twojego warsztatu.</p>
        </div>

        {canAddCustomer && (
          <Button onClick={() => setIsDialogOpen(true)} className="bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-medium shadow-lg shadow-cyan-500/25 transition-all duration-300 hover:scale-105 rounded-full px-6 h-10 inline-flex items-center justify-center border-0">
            <Plus className="mr-2 h-4 w-4" /> Nowy Klient
          </Button>
        )}
      </div>

      {/* Main Content Area */}
      <GlassCard className="flex flex-col gap-6 border-white/5">
        {/* Search Bar */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400" />
          <Input
            type="text"
            placeholder="Szukaj klienta po nazwisku lub e-mailu..."
            className="pl-10 bg-zinc-900/50 border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus-visible:ring-cyan-500 rounded-xl"
            value={searchTerm}
            onChange={(e) => handleSearchChange(e.target.value)}
          />
        </div>

        {/* Customers Table */}
        <div className="overflow-x-auto rounded-xl border border-zinc-800/50">
          {isDialogOpen && (
            <CustomerDialog
              onClose={() => setIsDialogOpen(false)}
              onSaved={() => void fetchCustomers()}
            />
          )}
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-zinc-900/80 text-zinc-400 uppercase tracking-wider text-xs font-semibold">
              <tr>
                <th className="px-6 py-4 rounded-tl-xl">Klient</th>
                <th className="px-6 py-4">Kontakt</th>
                <th className="px-6 py-4">Flota (Pojazdy)</th>
                <th className="px-6 py-4 text-right rounded-tr-xl">Akcje</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/50 bg-transparent">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-zinc-500 animate-pulse">
                    Ładowanie danych...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-zinc-500">
                    Nie znaleziono klientów spełniających kryteria.
                  </td>
                </tr>
              ) : (
                customers.map((customer) => (
                  <tr
                    key={customer.id}
                    className="group hover:bg-zinc-800/30 transition-colors duration-200 cursor-pointer"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full bg-gradient-to-br from-cyan-900/50 to-blue-900/50 border border-cyan-500/20 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
                          <User className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="font-medium text-zinc-100">{customer.fullName}</p>
                          <p className="text-xs text-zinc-500 mt-0.5">{customer.companyName || "Klient indywidualny"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2 text-zinc-300">
                          <Mail className="h-3.5 w-3.5 text-zinc-500" />
                          <span>{customer.email}</span>
                        </div>
                        <div className="flex items-center gap-2 text-zinc-300">
                          <Phone className="h-3.5 w-3.5 text-zinc-500" />
                          <span>{customer.phone || "Brak numeru"}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className="flex -space-x-2">
                          {(customer.vehicles || []).map((_, i) => (
                            <div key={i} className="h-8 w-8 rounded-full bg-zinc-800 border-2 border-zinc-950 flex items-center justify-center shadow-sm">
                              <Car className="h-4 w-4 text-zinc-400" />
                            </div>
                          ))}
                        </div>
                        <span className="text-xs font-medium text-cyan-400 bg-cyan-400/10 px-2.5 py-1 rounded-full ml-2">
                          {(customer.vehicles || []).length} szt.
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <Link
                        href={`/customers/${customer.id}`}
                        className="inline-flex h-9 items-center justify-center whitespace-nowrap text-sm font-medium text-zinc-400 hover:text-cyan-400 hover:bg-cyan-400/10 rounded-full px-4 transition-colors"
                      >
                        Szczegóły
                      </Link>
                    </td>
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
    </div>
  );
}
