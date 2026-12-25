"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Car,
  Wrench,
  Package,
  Settings,
  Receipt,
  CarFront,
  ShieldAlert,
  CalendarDays,
  Truck,
  History,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

interface SidebarProps {
  mobileOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ mobileOpen = false, onClose }: SidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();

  const links = [
    { href: "/", label: "Pulpit", icon: LayoutDashboard },
    { href: "/calendar", label: "Terminarz", icon: CalendarDays },
    { href: "/orders", label: "Zlecenia Naprawy", icon: Wrench },
    { href: "/invoices", label: "Faktury", icon: Receipt },
    { href: "/customers", label: "Klienci", icon: Users },
    { href: "/vehicles", label: "Pojazdy", icon: Car },
    { href: "/fleet", label: "Moje Auta", icon: CarFront },
  ];

  if (user?.role !== "RECEPTIONIST") {
    links.push({ href: "/inventory", label: "Magazyn", icon: Package });
  }

  links.push({ href: "/suppliers", label: "Dostawcy", icon: Truck });

  if (user?.role === "ADMIN" || user?.role === "OWNER") {
    links.push({ href: "/team", label: "Zespół", icon: ShieldAlert });
    links.push({ href: "/audit-logs", label: "Dziennik Audytu", icon: History });
    links.push({ href: "/settings", label: "Ustawienia", icon: Settings });
  }

  const navContent = (
    <>
      <div className="p-6 border-b border-border flex items-center justify-between">
        <Link href="/" onClick={onClose} className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-black font-black text-sm">
            FC
          </div>
          <h1 className="text-xl font-bold bg-gradient-to-r from-cyan-400 to-blue-400 bg-clip-text text-transparent">
            FleetCore
          </h1>
        </Link>
        {onClose && (
          <button
            onClick={onClose}
            className="md:hidden text-zinc-400 hover:text-white p-1"
            aria-label="Zamknij menu"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>
      <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
        {links.map((link) => {
          const isActive =
            link.href === "/"
              ? pathname === "/"
              : pathname.startsWith(link.href);

          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={onClose}
              className={`flex items-center px-3.5 py-2.5 rounded-lg transition-colors text-sm font-medium ${
                isActive
                  ? "bg-primary/20 text-primary"
                  : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
              }`}
            >
              <link.icon
                className={`mr-3 h-4.5 w-4.5 ${
                  isActive ? "text-primary" : "text-muted-foreground"
                }`}
              />
              {link.label}
            </Link>
          );
        })}
      </nav>
      <div className="p-4 border-t border-border text-xs text-muted-foreground flex items-center justify-between">
        <span>FleetCore</span>
        <span className="font-mono text-zinc-500">v1.0.0</span>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="w-64 border-r border-border bg-secondary/30 flex-col hidden md:flex backdrop-blur-xl shrink-0">
        {navContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-zinc-950 border-r border-border flex flex-col h-full shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
