"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar, CalendarDays, CalendarCheck, ListChecks, Settings, Users, BookOpen, BarChart3, Tags, Building2 } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/tarefas", label: "Tarefas", icon: ListChecks },
  { href: "/plano", label: "Plano", icon: Calendar },
  { href: "/calendario", label: "Agenda real", icon: CalendarDays },
  { href: "/fechamento", label: "Fechamento", icon: CalendarCheck },
  { href: "/dashboard", label: "Dashboard", icon: BarChart3 },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
  { href: "/manual", label: "Manual", icon: BookOpen },
];

export function NavLinks({ isAdmin = false, isSuperAdmin = false }: { isAdmin?: boolean; isSuperAdmin?: boolean }) {
  const pathname = usePathname();
  const items = [
    ...ITEMS,
    ...(isAdmin
      ? [
          { href: "/especies", label: "Espécies", icon: Tags },
          { href: "/usuarios", label: "Usuários", icon: Users },
        ]
      : []),
    // Aba exclusiva do super-admin (dono do app) — não interfere no uso normal.
    ...(isSuperAdmin ? [{ href: "/escritorios", label: "Escritórios", icon: Building2 }] : []),
  ];
  return (
    <div className="flex items-center gap-1">
      {items.map((item) => {
        const Icon = item.icon;
        const active = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors",
              active && "bg-muted font-medium",
              !active && "hover:bg-muted",
            )}
          >
            <Icon className="h-4 w-4" />
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
