import Link from "next/link";
import { ArrowRight, Home } from "lucide-react";
import { getTenant, isPlatformHost } from "@/lib/tenant";

export const metadata = { title: "Página no encontrada" };

/** El "0" del 404: un plato vacío con una llama que titila (la animación vive en app/globals.css). */
function EmptyPlate() {
  return (
    <svg viewBox="0 0 120 120" className="h-[0.8em] w-[0.8em] shrink-0" aria-hidden>
      <circle cx="60" cy="60" r="56" className="fill-white stroke-stone-200 dark:fill-stone-900 dark:stroke-stone-700" strokeWidth="3" />
      <circle cx="60" cy="60" r="40" className="fill-stone-50 stroke-stone-200 dark:fill-stone-950 dark:stroke-stone-800" strokeWidth="2" />
      <g transform="translate(60 61) scale(1.3) translate(-60 -48)">
        <g className="nf-flame">
        <path
          d="M60 30c3.6 7.2 12.6 11.7 12.6 23 0 7.6-5.6 13-12.6 13s-12.6-5.4-12.6-13c0-5 2.5-8.6 5.4-11 .3 4.1 2 6.8 5 7.9C56.7 43.2 57.5 36.5 60 30z"
          fill="#D0730E"
        />
        <path d="M60.4 51c1.8 2.9 5 4.5 5 8.1 0 3-2.3 5.2-5.1 5.2-2.7 0-4.8-2.1-4.8-4.9 0-3.2 2.9-5 4.9-8.4z" fill="#FFD166" />
        </g>
      </g>
    </svg>
  );
}

// 404 de todo el sitio: en brasaya.com invita a crear un restaurante; en un restaurante, a ver su menú
export default async function NotFound() {
  let platform = false;
  let restaurantName: string | null = null;
  try {
    platform = await isPlatformHost();
    if (!platform) restaurantName = (await getTenant())?.name ?? null;
  } catch {
    platform = true;
  }

  const copy = platform
    ? {
        eyebrow: "Brasaya",
        title: "Esta página se quedó sin brasa",
        text: "La dirección que buscó no existe o cambió de lugar. Si quería crear su restaurante, la dirección correcta es brasaya.com/registro.",
        primary: { href: "/registro", label: "Crear mi restaurante" },
      }
    : {
        eyebrow: restaurantName ?? "Página no encontrada",
        title: "Este plato no está en la carta",
        text: "La página que buscó no existe o ya no está disponible. Puede volver al inicio o revisar lo que hay hoy en el menú.",
        primary: { href: "/menu", label: "Ver el menú" },
      };

  return (
    <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-stone-50 px-4 py-16 dark:bg-stone-950">
      {/* Resplandor cálido detrás del plato */}
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/3 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-500/15 blur-3xl dark:bg-primary-600/20" />

      <div className="relative w-full max-w-lg text-center">
        <p className="mb-6 text-xs font-semibold uppercase tracking-[0.2em] text-primary-700 dark:text-primary-400">{copy.eyebrow}</p>

        <p
          className="font-display mx-auto mb-8 flex items-center justify-center gap-[0.06em] text-[6.5rem] font-bold leading-none tracking-tight text-stone-900 sm:text-[8.5rem] dark:text-white"
          aria-label="Error 404"
        >
          <span aria-hidden>4</span>
          <EmptyPlate />
          <span aria-hidden>4</span>
        </p>

        <h1 className="font-display mb-3 text-2xl font-semibold text-stone-900 sm:text-3xl dark:text-white">{copy.title}</h1>
        <p className="mx-auto mb-8 max-w-md text-pretty text-stone-600 dark:text-stone-400">{copy.text}</p>

        <div className="flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          <Link
            href={copy.primary.href}
            className="btn-press group inline-flex items-center justify-center gap-2 rounded-full bg-primary-600 px-6 py-3 font-semibold text-white shadow-lg shadow-primary-900/20 hover:bg-primary-700"
          >
            {copy.primary.label}
            <ArrowRight className="h-4 w-4 transition-transform duration-200 ease-out group-hover:translate-x-0.5" />
          </Link>
          <Link
            href="/"
            className="btn-press inline-flex items-center justify-center gap-2 rounded-full border border-stone-300 bg-white/95 px-6 py-3 font-semibold text-stone-800 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
          >
            <Home className="h-4 w-4" />
            Ir al inicio
          </Link>
        </div>
      </div>
    </main>
  );
}
