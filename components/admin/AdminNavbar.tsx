"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  UtensilsCrossed,
  CalendarDays,
  BookOpen,
  ShoppingBag,
  Menu,
  X,
  BarChart3,
  Star,
  MessageSquare,
  ChefHat,
  Ticket,
  Users,
  Settings,
  Globe,
  PanelLeftClose,
  PanelLeftOpen,
  CreditCard,
  QrCode,
  LifeBuoy,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
  GripVertical,
  RotateCcw,
  Check,
} from "lucide-react";
import { useEffect, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import AdminThemeToggle from "@/components/admin/AdminThemeToggle";
import SignOutButton from "@/components/SignOutButton";
import { LEGAL } from "@/lib/legal";

interface AdminNavbarProps {
  user: {
    firstName: string | null;
    lastName: string | null;
    emailAddresses: { emailAddress: string }[];
  };
  /** Escritorio: barra lateral oculta */
  sidebarHidden: boolean;
  onToggleSidebar: () => void;
}

const navItems = [
  {
    name: "Dashboard",
    href: "/admin",
    icon: LayoutDashboard,
  },
  {
    name: "Panel Chef",
    href: "/admin/cocina",
    icon: ChefHat,
  },
  {
    name: "Tiqueteras",
    href: "/admin/tiqueteras",
    icon: Ticket,
  },
  {
    name: "Menú",
    href: "/admin/menu",
    icon: UtensilsCrossed,
  },
  {
    name: "Pedidos",
    href: "/admin/pedidos",
    icon: ShoppingBag,
  },
  {
    name: "Estadísticas",
    href: "/admin/estadisticas",
    icon: BarChart3,
  },
  {
    name: "Sugerencias",
    href: "/admin/sugerencias",
    icon: MessageSquare,
  },
  {
    name: "Platos Destacados",
    href: "/admin/platos-destacados",
    icon: Star,
  },
  {
    name: "Mesas",
    href: "/admin/qr-mesas",
    icon: UtensilsCrossed,
  },
  {
    name: "Código QR",
    href: "/admin/codigo-qr",
    icon: QrCode,
  },
  {
    name: "Panel Mesero",
    href: "/mesero",
    icon: ShoppingBag,
  },
  {
    name: "Equipo",
    href: "/admin/meseros",
    icon: Users,
  },
  {
    name: "Destacados",
    href: "/admin/daily-specials",
    icon: CalendarDays,
  },
  {
    name: "Chat Cocina",
    href: "/admin/chat",
    icon: ChefHat,
  },
  {
    name: "Blog",
    href: "/admin/blog",
    icon: BookOpen,
  },
  {
    name: "Ver sitio",
    href: "/",
    icon: Globe,
    external: true,
  },
  {
    name: "Suscripción",
    href: "/admin/suscripcion",
    icon: CreditCard,
  },
  {
    name: "Configuración",
    href: "/admin/configuracion",
    icon: Settings,
  },
  {
    // Ayuda directa por WhatsApp con Brasaya
    name: "Soporte",
    href: `https://wa.me/${LEGAL.whatsapp}?text=${encodeURIComponent("Hola, necesito ayuda con mi restaurante en Brasaya.")}`,
    icon: LifeBuoy,
    external: true,
  },
];

type NavItem = (typeof navItems)[number];

/** Orden elegido por el usuario (hrefs), guardado en este navegador. */
const ORDER_KEY = "admin-nav-order";

/** Aplica el orden guardado; las opciones nuevas (no guardadas) quedan al final en su orden original. */
function applyOrder(order: string[]): NavItem[] {
  const byHref = new Map(navItems.map((item) => [item.href, item]));
  const sorted = order.map((href) => byHref.get(href)).filter((item): item is NavItem => !!item);
  return [...sorted, ...navItems.filter((item) => !order.includes(item.href))];
}

function readOrder(): string[] | null {
  try {
    const raw = localStorage.getItem(ORDER_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) && parsed.every((x) => typeof x === "string") ? parsed : null;
  } catch {
    return null;
  }
}

function saveOrder(items: NavItem[] | null) {
  try {
    if (items) localStorage.setItem(ORDER_KEY, JSON.stringify(items.map((item) => item.href)));
    else localStorage.removeItem(ORDER_KEY);
  } catch {
    // Sin almacenamiento (modo privado): el orden dura hasta recargar
  }
}

const isActiveLink = (pathname: string, href: string) =>
  pathname === href || (href !== "/admin" && href !== "/" && pathname.startsWith(`${href}/`));

/**
 * Navegación del admin (única en todo el panel):
 *  - Escritorio (md+): barra lateral izquierda fija, con las opciones desplazables y el usuario al pie.
 *  - Celular: barra superior con menú hamburguesa; las opciones se desplazan y el usuario queda fijo abajo.
 * El contenido debe dejar espacio: `md:pl-64` (lateral) y `pt-12 md:pt-0` (barra superior móvil); ver app/admin/layout.tsx.
 */
export default function AdminNavbar({ user, sidebarHidden, onToggleSidebar }: AdminNavbarProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // Orden de las opciones: el original en el servidor y en el primer render (sin desajuste de
  // hidratación); el guardado se aplica después de montar.
  const [items, setItems] = useState<NavItem[]>(navItems);
  const [sorting, setSorting] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);

  useEffect(() => {
    const order = readOrder();
    if (order) setItems(applyOrder(order));
  }, []);

  const update = (next: NavItem[]) => {
    setItems(next);
    saveOrder(next);
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    update(next);
  };

  const reset = () => {
    setItems(navItems);
    saveOrder(null);
  };

  const linkProps = (item: NavItem) =>
    item.external ? { target: "_blank", rel: "noopener noreferrer" } : {};

  /** Fila en modo ordenar: se arrastra (escritorio) o se mueve con las flechas (celular y teclado). */
  const sortRow = (item: NavItem, index: number, mobile = false) => {
    const Icon = item.icon;
    return (
      <li
        key={item.href}
        draggable={!mobile}
        onDragStart={(e) => {
          setDragging(item.href);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          e.preventDefault();
          const from = items.findIndex((x) => x.href === dragging);
          if (from !== -1 && from !== index) move(from, index);
        }}
        onDragEnd={() => setDragging(null)}
        className={`flex items-center gap-2 rounded-lg border border-dashed px-2 ${mobile ? "py-2" : "py-1.5"} text-sm font-medium ${
          dragging === item.href
            ? "border-primary-500 bg-primary-50 dark:bg-primary-950/40 opacity-70"
            : "border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800"
        } text-gray-700 dark:text-gray-300 ${mobile ? "" : "cursor-grab active:cursor-grabbing"}`}
      >
        {!mobile && <GripVertical className="w-4 h-4 shrink-0 text-gray-400" aria-hidden />}
        <Icon className="w-5 h-5 shrink-0" />
        <span className="flex-1 truncate">{item.name}</span>
        <button
          type="button"
          onClick={() => move(index, index - 1)}
          disabled={index === 0}
          aria-label={`Subir ${item.name}`}
          className="p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => move(index, index + 1)}
          disabled={index === items.length - 1}
          aria-label={`Bajar ${item.name}`}
          className="p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </li>
    );
  };

  /** Botón para entrar o salir del modo ordenar, y "Restablecer" mientras se ordena. */
  const sortControls = (
    <div className="flex items-center justify-between gap-2 px-1 pb-2">
      {sorting ? (
        <>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Restablecer
          </button>
          <button
            type="button"
            onClick={() => setSorting(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-700"
          >
            <Check className="w-3.5 h-3.5" /> Listo
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setSorting(true)}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
        >
          <ArrowUpDown className="w-3.5 h-3.5" /> Ordenar
        </button>
      )}
    </div>
  );

  const userBlock = (
    <div className="px-4 py-1">
      <div className="flex items-center gap-3">
        <UserButton afterSignOutUrl="/" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
            {user.firstName} {user.lastName}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
            {user.emailAddresses[0]?.emailAddress}
          </p>
        </div>
      </div>
      <SignOutButton className="mt-3 w-full justify-center rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors" />
    </div>
  );

  return (
    <>
      {/* Escritorio: barra lateral izquierda */}
      <aside
        aria-hidden={sidebarHidden}
        className={`hidden md:flex fixed inset-y-0 left-0 z-50 w-64 flex-col bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 transition-[transform,visibility] duration-200 ${
          sidebarHidden ? "-translate-x-full invisible" : "translate-x-0"
        }`}
      >
        <div className="h-14 shrink-0 flex items-center justify-between pl-5 pr-2 border-b border-gray-100 dark:border-gray-700">
          <span className="text-sm font-semibold text-primary-500 tracking-wide">Admin</span>
          <div className="flex items-center gap-1">
            <AdminThemeToggle />
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Ocultar menú lateral"
              title="Ocultar menú lateral"
              className="p-2 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              <PanelLeftClose className="w-5 h-5" />
            </button>
          </div>
        </div>

        <nav aria-label="Administración" className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-3 px-3">
          {sortControls}
          {sorting && (
            <p className="px-1 pb-2 text-xs text-gray-500 dark:text-gray-400">
              Arrastra las opciones o usa las flechas. El orden se guarda en este navegador.
            </p>
          )}
          <ul className="flex flex-col gap-1">
            {sorting ? items.map((item, i) => sortRow(item, i)) : items.map((item) => {
              const Icon = item.icon;
              const active = isActiveLink(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    {...linkProps(item)}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                      active
                        ? "bg-primary-500 text-white"
                        : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="truncate">{item.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="shrink-0 border-t border-gray-200 dark:border-gray-700 py-3">{userBlock}</div>
      </aside>

      {/* Escritorio con la barra oculta: botones flotantes para mostrarla y cambiar el tema */}
      {sidebarHidden && (
        <div className="hidden md:flex fixed top-3 left-3 z-50 items-center gap-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-800/95 shadow-sm backdrop-blur p-0.5">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Mostrar menú lateral"
            title="Mostrar menú lateral"
            className="p-2 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <PanelLeftOpen className="w-5 h-5" />
          </button>
          <AdminThemeToggle />
        </div>
      )}

      {/* Celular: barra superior + menú hamburguesa */}
      <div className="md:hidden fixed top-0 inset-x-0 z-50 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between h-11 px-4">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={mobileMenuOpen}
            className="p-2 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
          <AdminThemeToggle />
        </div>

        {mobileMenuOpen && (
          // Altura limitada al alto visible (menos la barra, h-11); dvh evita que la barra del navegador
          // móvil lo tape. Solo la lista hace scroll (min-h-0 es necesario en un flex column).
          <div className="flex flex-col max-h-[calc(100dvh-2.75rem)] border-t border-gray-200 dark:border-gray-700">
            <nav aria-label="Administración" className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col gap-2 py-4 px-2">
              {sortControls}
              {sorting ? (
                <ul className="flex flex-col gap-1.5">{items.map((item, i) => sortRow(item, i, true))}</ul>
              ) : items.map((item) => {
                const Icon = item.icon;
                const active = isActiveLink(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    {...linkProps(item)}
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-all ${
                      active
                        ? "bg-primary-500 text-white"
                        : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    {item.name}
                  </Link>
                );
              })}
            </nav>
            <div className="shrink-0 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 py-3">
              {userBlock}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
