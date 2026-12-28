"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  UtensilsCrossed,
  CalendarDays,
  BookOpen,
  ShoppingBag,
  BarChart3,
  Star,
  MessageSquare,
  ChefHat,
  Ticket,
  Users,
  Settings,
  Globe,
  CreditCard,
  QrCode,
  LifeBuoy,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
  RotateCcw,
  Check,
  X,
  Moon,
  Sun,
  ConciergeBell,
  MessagesSquare,
  Grid2x2,
  Armchair,
  Ellipsis,
  Flame,
  Store,
  HeartHandshake,
  Menu as MenuIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import ThemeModeMenu from "@/components/ThemeModeMenu";
import SignOutButton from "@/components/SignOutButton";
import { useBranding } from "@/context/TenantContext";
import { LEGAL } from "@/lib/legal";

interface AdminNavbarProps {
  user: {
    firstName: string | null;
    lastName: string | null;
    emailAddresses: { emailAddress: string }[];
  };
}

type Icon = typeof LayoutDashboard;
interface NavItem {
  name: string;
  href: string;
  icon: Icon;
  /** Línea corta bajo el nombre en los menús desplegables */
  hint: string;
}
interface NavGroup {
  id: string;
  label: string;
  icon: Icon;
  items: NavItem[];
}

/** Opciones del panel agrupadas por tarea (barra superior en escritorio, hoja "Más" en el celular). */
const groups: NavGroup[] = [
  {
    id: "operacion",
    label: "Operación",
    icon: Flame,
    items: [
      { name: "Pedidos", href: "/admin/pedidos", icon: ShoppingBag, hint: "Domicilios y para recoger" },
      { name: "Mesas", href: "/admin/qr-mesas", icon: UtensilsCrossed, hint: "Pedidos en el local y QR de cada mesa" },
      { name: "Panel Chef", href: "/admin/cocina", icon: ChefHat, hint: "Lo que la cocina tiene por preparar" },
      { name: "Panel Mesero", href: "/mesero", icon: ConciergeBell, hint: "Tomar pedidos en las mesas" },
      { name: "Meseros y chefs", href: "/admin/meseros", icon: Users, hint: "Crear a tu equipo y darle acceso" },
      { name: "Chat Cocina", href: "/admin/chat", icon: MessagesSquare, hint: "Mensajes entre meseros y cocina" },
    ],
  },
  {
    id: "carta",
    label: "Carta",
    icon: BookOpen,
    items: [
      { name: "Menú", href: "/admin/menu", icon: UtensilsCrossed, hint: "Categorías, platos y precios" },
      { name: "Destacados", href: "/admin/daily-specials", icon: CalendarDays, hint: "Plato y almuerzo del día" },
      { name: "Platos Destacados", href: "/admin/platos-destacados", icon: Star, hint: "Los que salen en la portada" },
      { name: "Código QR", href: "/admin/codigo-qr", icon: QrCode, hint: "QR de tu sitio para imprimir o compartir" },
      { name: "Blog", href: "/admin/blog", icon: BookOpen, hint: "Noticias y publicaciones" },
    ],
  },
  {
    id: "clientes",
    label: "Clientes",
    icon: HeartHandshake,
    items: [
      { name: "Tiqueteras", href: "/admin/tiqueteras", icon: Ticket, hint: "Comidas prepagadas de tus clientes" },
      { name: "Sugerencias", href: "/admin/sugerencias", icon: MessageSquare, hint: "Lo que te escriben tus clientes" },
    ],
  },
  {
    id: "negocio",
    label: "Negocio",
    icon: Store,
    items: [
      { name: "Estadísticas", href: "/admin/estadisticas", icon: BarChart3, hint: "Ventas y platos más pedidos" },
      { name: "Suscripción", href: "/admin/suscripcion", icon: CreditCard, hint: "Tu plan de Brasaya" },
      { name: "Configuración", href: "/admin/configuracion", icon: Settings, hint: "Datos, horario, pagos y avisos" },
    ],
  },
];

const HOME: NavItem = { name: "Inicio", href: "/admin", icon: LayoutDashboard, hint: "" };
const SUPPORT_URL = `https://wa.me/${LEGAL.whatsapp}?text=${encodeURIComponent("Hola, necesito ayuda con mi restaurante en Brasaya.")}`;

/** Pestañas fijas abajo en el celular (las más usadas); el resto está en "Más". */
const TABS: NavItem[] = [
  HOME,
  { name: "Pedidos", href: "/admin/pedidos", icon: ShoppingBag, hint: "" },
  { name: "Menú", href: "/admin/menu", icon: UtensilsCrossed, hint: "" },
  { name: "Mesas", href: "/admin/qr-mesas", icon: Armchair, hint: "" },
];

// --- Orden personalizado (dentro de cada grupo), guardado en este navegador ------------------

const ORDER_KEY = "admin-nav-order";

function readOrder(): string[] | null {
  try {
    const raw = localStorage.getItem(ORDER_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) && parsed.every((x) => typeof x === "string") ? parsed : null;
  } catch {
    return null;
  }
}

function saveOrder(list: NavGroup[] | null) {
  try {
    if (list) localStorage.setItem(ORDER_KEY, JSON.stringify(list.flatMap((g) => g.items.map((i) => i.href))));
    else localStorage.removeItem(ORDER_KEY);
  } catch {
    // Sin almacenamiento (modo privado): el orden dura hasta recargar
  }
}

/** Ordena las opciones de cada grupo según la lista guardada; las nuevas quedan al final. */
function applyOrder(order: string[]): NavGroup[] {
  const pos = (href: string) => {
    const i = order.indexOf(href);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return groups.map((g) => ({
    ...g,
    items: g.items
      .map((item, i) => ({ item, i }))
      .sort((a, b) => pos(a.item.href) - pos(b.item.href) || a.i - b.i)
      .map(({ item }) => item),
  }));
}

/** Páginas con su propia barra fija abajo (el carrito del mesero): sin pestañas del panel. */
export const hidesTabBar = (pathname: string) => pathname.startsWith("/mesero/mesa/");

const isActiveLink = (pathname: string, href: string) =>
  pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));

/** Cierra un menú al tocar fuera o con Escape. */
function useDismiss(open: boolean, close: () => void, ...refs: React.RefObject<HTMLElement | null>[]) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!refs.some((r) => r.current?.contains(e.target as Node))) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

/**
 * Navegación del admin (única en todo el panel):
 *  - Escritorio (md+): barra superior oscura con el restaurante, "Inicio" y menús por tarea
 *    (Operación, Carta, Clientes, Negocio); a la derecha Ver sitio, Soporte, tema y la cuenta.
 *  - Celular: barra superior delgada + pestañas fijas abajo (Inicio, Pedidos, Menú, Mesas, Más);
 *    "Más" abre una hoja con todas las opciones, la cuenta y "Cerrar sesión".
 * El contenido deja espacio: `pt-12 md:pt-16` arriba y `pb-20 md:pb-0` abajo (ver AdminShell).
 */
export default function AdminNavbar({ user }: AdminNavbarProps) {
  const pathname = usePathname();
  const branding = useBranding();
  const [nav, setNav] = useState<NavGroup[]>(groups);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sorting, setSorting] = useState(false);
  const barRef = useRef<HTMLElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  // Orden guardado: se aplica tras montar (servidor y primer render usan el original)
  useEffect(() => {
    const order = readOrder();
    if (order) setNav(applyOrder(order));
  }, []);

  // Al navegar se cierran los menús
  useEffect(() => {
    setOpenGroup(null);
    setAccountOpen(false);
    setSheetOpen(false);
  }, [pathname]);

  // La hoja del celular bloquea el scroll de la página mientras está abierta
  useEffect(() => {
    if (!sheetOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sheetOpen]);

  useDismiss(!!openGroup, () => setOpenGroup(null), barRef);
  useDismiss(accountOpen, () => setAccountOpen(false), accountRef);

  const move = (groupId: string, from: number, to: number) => {
    const next = nav.map((g) => {
      if (g.id !== groupId || to < 0 || to >= g.items.length) return g;
      const items = [...g.items];
      const [item] = items.splice(from, 1);
      items.splice(to, 0, item);
      return { ...g, items };
    });
    setNav(next);
    saveOrder(next);
  };

  const resetOrder = () => {
    setNav(groups);
    saveOrder(null);
  };

  const groupActive = (g: NavGroup) => g.items.some((i) => isActiveLink(pathname, i.href));
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ");
  const email = user.emailAddresses[0]?.emailAddress ?? "";
  const initials = (fullName || email || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  const brand = (
    <Link href="/admin" className="flex min-w-0 items-center gap-2.5">
      {branding.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={branding.logoUrl} alt="" className="h-8 w-8 shrink-0 rounded-lg bg-white/10 object-cover" />
      ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white">
          <Flame className="h-4 w-4" />
        </span>
      )}
      <span className="truncate font-display text-[15px] font-semibold text-white">{branding.name}</span>
    </Link>
  );

  const themeButton = (
    <ThemeModeMenu className="relative rounded-lg p-2 text-stone-300 transition-colors hover:bg-white/10 hover:text-white">
      {(isDark) => (isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />)}
    </ThemeModeMenu>
  );

  /** Lista para ordenar: cada grupo con sus opciones y flechas para subir o bajar. */
  const sortPanel = (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-stone-600 dark:text-stone-300">
          Cambia el orden de las opciones dentro de cada menú. Se guarda en este navegador.
        </p>
      </div>
      {nav.map((g) => (
        <div key={g.id}>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">{g.label}</p>
          <ul className="space-y-1">
            {g.items.map((item, i) => {
              const ItemIcon = item.icon;
              return (
                <li key={item.href} className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-sm dark:border-stone-700 dark:bg-stone-900">
                  <ItemIcon className="h-4 w-4 shrink-0 text-stone-500" />
                  <span className="flex-1 truncate text-stone-800 dark:text-stone-100">{item.name}</span>
                  <button type="button" onClick={() => move(g.id, i, i - 1)} disabled={i === 0} aria-label={`Subir ${item.name}`}
                    className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-30 dark:text-stone-300 dark:hover:bg-stone-800">
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => move(g.id, i, i + 1)} disabled={i === g.items.length - 1} aria-label={`Bajar ${item.name}`}
                    className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-30 dark:text-stone-300 dark:hover:bg-stone-800">
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <div className="flex justify-between gap-2 pt-1">
        <button type="button" onClick={resetOrder}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800">
          <RotateCcw className="h-4 w-4" /> Restablecer
        </button>
        <button type="button" onClick={() => setSorting(false)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700">
          <Check className="h-4 w-4" /> Listo
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* ───────────── Escritorio: barra superior ───────────── */}
      <header className="fixed inset-x-0 top-0 z-50 hidden h-16 border-b border-white/10 bg-primary-900/85 backdrop-blur-xl backdrop-saturate-150 md:block">
        {/* Brillo de brasa en el borde inferior */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary-300/70 to-transparent" />
        <div className="mx-auto flex h-full max-w-7xl items-center gap-6 px-4 lg:px-8">
          <div className="w-48 shrink-0 lg:w-56">{brand}</div>

          <nav ref={barRef} aria-label="Administración" className="flex h-full flex-1 items-center gap-1">
            <Link
              href="/admin"
              aria-current={pathname === "/admin" ? "page" : undefined}
              className={`relative flex h-full items-center px-3 text-sm font-medium transition-colors ${
                pathname === "/admin" ? "text-white" : "text-white/70 hover:text-white"
              }`}
            >
              Inicio
              {pathname === "/admin" && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-white" />}
            </Link>

            {nav.map((g) => {
              const active = groupActive(g);
              const open = openGroup === g.id;
              return (
                <div key={g.id} className="relative flex h-full items-center">
                  <button
                    type="button"
                    onClick={() => setOpenGroup(open ? null : g.id)}
                    aria-expanded={open}
                    aria-haspopup="true"
                    className={`relative flex h-full items-center gap-1 px-3 text-sm font-medium transition-colors ${
                      active || open ? "text-white" : "text-white/70 hover:text-white"
                    }`}
                  >
                    {g.label}
                    <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
                    {active && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-white" />}
                  </button>

                  {open && (
                    <div className="absolute left-0 top-full mt-2 w-80 origin-top-left rounded-2xl border border-stone-200 bg-white p-2 shadow-2xl shadow-black/20 dark:border-stone-700 dark:bg-stone-900">
                      {g.items.map((item) => {
                        const ItemIcon = item.icon;
                        const itemActive = isActiveLink(pathname, item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            aria-current={itemActive ? "page" : undefined}
                            className={`flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors ${
                              itemActive ? "bg-primary-50 dark:bg-primary-950/50" : "hover:bg-stone-100 dark:hover:bg-stone-800"
                            }`}
                          >
                            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                              itemActive ? "bg-primary-600 text-white" : "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300"
                            }`}>
                              <ItemIcon className="h-4 w-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-stone-900 dark:text-white">{item.name}</span>
                              <span className="block text-xs text-stone-500 dark:text-stone-400">{item.hint}</span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1">
            <a href="/" target="_blank" rel="noopener noreferrer" title="Ver mi sitio"
              className="hidden items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white lg:inline-flex">
              <Globe className="h-4 w-4" /> Ver sitio
            </a>
            <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" title="Soporte por WhatsApp" aria-label="Soporte"
              className="rounded-lg p-2 text-white/80 hover:bg-white/10 hover:text-white">
              <LifeBuoy className="h-5 w-5" />
            </a>
            {themeButton}

            {/* Cuenta: avatar con menú (perfil de Clerk, ordenar el menú y cerrar sesión) */}
            <div ref={accountRef} className="relative ml-1">
              <button
                type="button"
                onClick={() => setAccountOpen((v) => !v)}
                aria-expanded={accountOpen}
                aria-label="Mi cuenta"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-sm font-bold text-white ring-2 ring-white/20 transition hover:ring-white/60"
              >
                {initials}
              </button>
              {accountOpen && (
                <div className="absolute right-0 top-full mt-3 w-72 rounded-2xl border border-stone-200 bg-white p-3 shadow-2xl shadow-black/20 dark:border-stone-700 dark:bg-stone-900">
                  <div className="flex items-center gap-3 px-1 pb-3">
                    <UserButton afterSignOutUrl="/" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-stone-900 dark:text-white">{fullName || "Mi cuenta"}</p>
                      <p className="truncate text-xs text-stone-500 dark:text-stone-400">{email}</p>
                    </div>
                  </div>
                  <div className="space-y-1 border-t border-stone-200 pt-2 dark:border-stone-700">
                    <button type="button" onClick={() => { setAccountOpen(false); setSorting(true); }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800">
                      <ArrowUpDown className="h-4 w-4" /> Ordenar el menú
                    </button>
                    <SignOutButton className="w-full rounded-lg px-2 py-2 text-sm text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800" />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Ordenar (escritorio): ventana centrada */}
      {sorting && (
        <div className="fixed inset-0 z-[60] hidden items-start justify-center bg-black/40 p-4 pt-24 md:flex" onClick={() => setSorting(false)}>
          <div role="dialog" aria-label="Ordenar el menú" onClick={(e) => e.stopPropagation()}
            className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-2xl bg-stone-50 p-5 shadow-2xl dark:bg-stone-950">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold text-stone-900 dark:text-white">Ordenar el menú</h2>
              <button type="button" onClick={() => setSorting(false)} aria-label="Cerrar" className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800">
                <X className="h-5 w-5" />
              </button>
            </div>
            {sortPanel}
          </div>
        </div>
      )}

      {/* ───────────── Celular: barra superior delgada ───────────── */}
      <div className="fixed inset-x-0 top-0 z-50 flex h-12 items-center justify-between gap-2 border-b border-white/10 bg-primary-900/85 backdrop-blur-xl backdrop-saturate-150 px-3 md:hidden">
        <div className="min-w-0 flex-1">{brand}</div>
        <div className="flex shrink-0 items-center">
          {themeButton}
          <button type="button" onClick={() => setSheetOpen(true)} aria-label="Abrir menú"
            className="rounded-lg p-2 text-white/80 hover:bg-white/10 hover:text-white">
            <MenuIcon className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* ───────────── Celular: pestañas abajo ───────────── */}
      <nav aria-label="Accesos rápidos" hidden={hidesTabBar(pathname)}
        className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-white/10 bg-primary-900/85 backdrop-blur-xl backdrop-saturate-150 pb-[env(safe-area-inset-bottom)] md:hidden">
        {TABS.map((tab) => {
          const TabIcon = tab.icon;
          const active = isActiveLink(pathname, tab.href);
          return (
            <Link key={tab.href} href={tab.href} aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? "text-white" : "text-white/70"}`}>
              {active && <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-white" />}
              <TabIcon className="h-5 w-5" />
              {tab.name}
            </Link>
          );
        })}
        <button type="button" onClick={() => setSheetOpen(true)} aria-label="Más opciones"
          className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${sheetOpen ? "text-white" : "text-white/70"}`}>
          <Ellipsis className="h-5 w-5" /> Más
        </button>
      </nav>

      {/* ───────────── Celular: hoja con todas las opciones ───────────── */}
      {sheetOpen && (
        <div className="fixed inset-0 z-[60] md:hidden" role="dialog" aria-label="Menú del panel">
          <div className="absolute inset-0 bg-black/50" onClick={() => { setSheetOpen(false); setSorting(false); }} />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-3xl bg-stone-50 shadow-2xl dark:bg-stone-950">
            <div className="flex items-center justify-between px-5 pb-2 pt-3">
              <span className="mx-auto h-1 w-10 rounded-full bg-stone-300 dark:bg-stone-700" aria-hidden />
            </div>
            <div className="flex items-center justify-between px-5 pb-3">
              <h2 className="font-semibold text-stone-900 dark:text-white">{sorting ? "Ordenar el menú" : "Todas las opciones"}</h2>
              <button type="button" onClick={() => { setSheetOpen(false); setSorting(false); }} aria-label="Cerrar menú"
                className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
              {sorting ? sortPanel : (
                <div className="space-y-5">
                  {nav.map((g) => (
                    <div key={g.id}>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">{g.label}</p>
                      <div className="grid grid-cols-2 gap-2">
                        {g.items.map((item) => {
                          const ItemIcon = item.icon;
                          const active = isActiveLink(pathname, item.href);
                          return (
                            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
                              className={`flex items-center gap-2.5 rounded-xl border px-3 py-3 text-sm font-medium ${
                                active
                                  ? "border-primary-500 bg-primary-50 text-primary-800 dark:bg-primary-950/50 dark:text-primary-200"
                                  : "border-stone-200 bg-white text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                              }`}>
                              <ItemIcon className="h-5 w-5 shrink-0" />
                              <span className="truncate">{item.name}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <div className="grid grid-cols-2 gap-2">
                    <a href="/" target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-2.5 rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-medium text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100">
                      <Globe className="h-5 w-5" /> Ver sitio
                    </a>
                    <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-2.5 rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-medium text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100">
                      <LifeBuoy className="h-5 w-5" /> Soporte
                    </a>
                  </div>
                  <button type="button" onClick={() => setSorting(true)}
                    className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 dark:text-stone-300">
                    <ArrowUpDown className="h-4 w-4" /> Ordenar el menú
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 border-t border-stone-200 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-stone-800">
              <UserButton afterSignOutUrl="/" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-stone-900 dark:text-white">{fullName || "Mi cuenta"}</p>
                <p className="truncate text-xs text-stone-500 dark:text-stone-400">{email}</p>
              </div>
              <SignOutButton label="Salir" className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 dark:border-stone-700 dark:text-stone-200" />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
