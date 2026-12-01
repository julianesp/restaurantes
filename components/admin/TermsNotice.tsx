"use client";

import { useState } from "react";
import Link from "next/link";
import { FileText } from "lucide-react";

// Aviso a dueños y administradores cuando cambian los términos o la política de datos: los enlaces
// y un botón que deja constancia de que los leyeron (POST /api/tenant/terms).
export default function TermsNotice({ updatedLabel }: { updatedLabel: string }) {
  const [state, setState] = useState<"idle" | "saving" | "done" | "error">("idle");
  if (state === "done") return null;

  const accept = async () => {
    setState("saving");
    try {
      const res = await fetch("/api/tenant/terms", { method: "POST" });
      setState(res.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  };

  return (
    <div role="region" aria-label="Actualización de términos" className="mx-4 mt-4 rounded-2xl border border-primary-200 bg-white p-4 shadow-sm sm:mx-6 lg:mx-8 dark:border-primary-900/50 dark:bg-gray-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <FileText className="hidden h-6 w-6 shrink-0 text-primary-600 sm:block dark:text-primary-400" aria-hidden />
        <div className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-300">
          <p className="font-semibold text-gray-900 dark:text-white">Actualizamos los términos ({updatedLabel})</p>
          <p>
            Ahora explican con detalle qué datos guarda Brasaya de su restaurante, su equipo y sus clientes. Léalos en los{" "}
            <Link href="/terminos" target="_blank" className="font-medium text-primary-700 underline dark:text-primary-400">términos</Link> y la{" "}
            <Link href="/privacidad" target="_blank" className="font-medium text-primary-700 underline dark:text-primary-400">política de datos</Link>.
            Si sigue usando Brasaya, los acepta.
          </p>
          {state === "error" && <p className="mt-1 text-red-600 dark:text-red-400">No se pudo guardar. Intente de nuevo.</p>}
        </div>
        <button
          type="button"
          onClick={accept}
          disabled={state === "saving"}
          className="btn-press shrink-0 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
        >
          {state === "saving" ? "Guardando…" : "Leído, acepto"}
        </button>
      </div>
    </div>
  );
}
