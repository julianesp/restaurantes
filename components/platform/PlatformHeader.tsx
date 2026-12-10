"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import BrasayaLogo from "@/components/BrasayaLogo";
import ThemeToggle from "@/components/ThemeToggle";

/**
 * Cabecera fija y transparente (solo desenfoque) de la landing de Brasaya. El texto se vuelve
 * legible sobre cualquier fondo gracias al contorno (ver .nav-outline-* en globals.css).
 */
const SECTIONS = [
  { href: "#servicios", label: "Servicios" },
  { href: "#recorrido", label: "Recorrido" },
  { href: "#empezar", label: "Cómo empezar" },
  { href: "#precio", label: "Precio" },
];

export default function PlatformHeader() {
  // Menú hamburguesa del celular (debajo de md): secciones + Iniciar sesión
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onResize = () => window.innerWidth >= 768 && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  // Texto oscuro con contorno blanco en tema claro (se lee sobre foto o fondo claro); claro en tema oscuro
  const link = "rounded-full px-3.5 py-2 transition-colors duration-200 text-gray-900 hover:text-black hover:bg-white/25 nav-outline-white dark:text-gray-100 dark:hover:text-white dark:hover:bg-white/[0.12]";

  return (
    // `contents`: no altera el diseño; solo agrupa barra y menú para detectar toques fuera
    <div ref={rootRef} className="contents">
    <header className="fixed inset-x-0 top-0 z-40 rounded-b-3xl border-b-2 border-primary-500 bg-transparent shadow-[0_10px_24px_-12px_rgb(var(--primary-600)/0.55)] backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <Link href="/" aria-label="Brasaya, inicio" className="group min-w-0">
          <BrasayaLogo size={32} outline />
        </Link>
        <nav className="hidden items-center gap-1 text-[15px] font-medium md:flex">
          {SECTIONS.map((s) => (
            <a key={s.href} href={s.href} className={link}>{s.label}</a>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          {/* /admin en el dominio raíz reparte: admin de Brasaya → /panel, dueño o equipo → su restaurante,
              sin restaurante → /registro. Sin sesión, el proxy pide iniciarla primero. <a>: puede saltar a otro subdominio */}
          <a href="/admin" className={`hidden text-sm font-semibold md:inline-flex ${link}`}>
            Iniciar sesión
          </a>
          <Link href="/registro" className="btn-press hidden whitespace-nowrap rounded-full bg-primary-600 px-4 py-2 text-sm font-semibold md:inline-flex text-white hover:bg-primary-700">
            Probar gratis
          </Link>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="platform-mobile-menu"
            aria-label={open ? "Cerrar menú" : "Abrir menú"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white/95 text-gray-800 shadow-sm backdrop-blur hover:bg-white dark:border-gray-700 dark:bg-gray-900/80 dark:text-gray-100 dark:hover:bg-gray-800 md:hidden"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
    </header>
      {/* Fuera del <header>: su backdrop-filter impediría que este panel desenfoque la página de atrás */}
      {/* Siempre montado para poder animar: baja con fade-in al abrir y sube con fade-out al cerrar */}
        <nav
          id="platform-mobile-menu"
          inert={!open}
          aria-hidden={!open}
          className={`fixed inset-x-3 top-[4.5rem] z-40 rounded-2xl border border-white/60 bg-white/40 p-2 shadow-xl backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-stone-900/40 transition-[opacity,transform,visibility] duration-200 ease-out motion-reduce:transition-none md:hidden ${
            open ? "visible translate-y-0 opacity-100" : "invisible pointer-events-none -translate-y-3 opacity-0"
          }`}
        >
          {SECTIONS.map((s) => (
            <a
              key={s.href}
              href={s.href}
              onClick={() => setOpen(false)}
              className="text-outline-black block rounded-xl px-4 py-3 text-center text-base font-semibold hover:bg-white/30 dark:hover:bg-white/10"
            >
              {s.label}
            </a>
          ))}
          <div className="my-1 border-t border-stone-900/10 dark:border-white/10" />
          <a
            href="/admin"
            className="text-outline-black block rounded-xl px-4 py-3 text-center text-base font-bold hover:bg-white/30 dark:hover:bg-white/10"
          >
            Iniciar sesión
          </a>
          <Link
            href="/registro"
            onClick={() => setOpen(false)}
            className="btn-press mt-1 block rounded-xl bg-primary-600 px-4 py-3 text-center text-base font-semibold text-white hover:bg-primary-700"
          >
            Probar gratis
          </Link>
        </nav>

    </div>
  );
}
