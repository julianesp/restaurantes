"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CloudUpload, HardDrive, Unplug, AlertTriangle } from "lucide-react";
import type { DriveStatus } from "@/lib/google-drive";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "long", timeStyle: "short" }) : "";

const RESULT: Record<string, { ok: boolean; text: string }> = {
  ok: { ok: true, text: "Listo: Google Drive quedó conectado y ya se hizo la primera copia." },
  conectado: { ok: true, text: "Google Drive quedó conectado. La primera copia no se pudo hacer ahora; se intentará esta noche." },
  cancelado: { ok: false, text: "No se conectó: cancelaste el permiso en Google." },
  "sin-permiso": { ok: false, text: "Solo el dueño o un administrador del restaurante puede conectar Google Drive." },
  error: { ok: false, text: "Google no completó la conexión. Intenta de nuevo." },
};

/** Copia diaria de las tiqueteras en el Google Drive del restaurante (/api/google/drive). */
export default function DriveBackupSettings() {
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [busy, setBusy] = useState<"" | "copia" | "desconectar">("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/google/drive", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setStatus).catch(() => setStatus(null));
    // Resultado al volver de Google (?drive=…)
    const result = new URLSearchParams(window.location.search).get("drive");
    if (result && RESULT[result]) {
      setMessage(RESULT[result]);
      const url = new URL(window.location.href);
      url.searchParams.delete("drive");
      window.history.replaceState(null, "", url.toString());
    }
  }, []);

  const backupNow = async () => {
    setBusy("copia");
    setMessage(null);
    try {
      const res = await fetch("/api/google/drive", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (data.status) setStatus(data.status);
      setMessage(res.ok ? { ok: true, text: "Copia hecha: revisa la carpeta de Brasaya en tu Google Drive." } : { ok: false, text: data.error || "No se pudo hacer la copia." });
    } finally {
      setBusy("");
    }
  };

  const unplug = async () => {
    if (!window.confirm("¿Desconectar Google Drive? Las copias que ya están en tu Drive se quedan allí; solo dejan de hacerse las nuevas.")) return;
    setBusy("desconectar");
    try {
      const res = await fetch("/api/google/drive", { method: "DELETE" });
      if (res.ok) setStatus(await res.json());
      setMessage({ ok: true, text: "Google Drive quedó desconectado." });
    } finally {
      setBusy("");
    }
  };

  return (
    <section id="copias" className="mt-10 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
      <h2 className="mb-1 flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
        <HardDrive className="h-5 w-5 text-primary-600" /> Copia de las tiqueteras en Google Drive
      </h2>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Cada noche guardamos en tu Google Drive un archivo con tus tiqueteras (clientes, comidas consumidas y restantes) y otro con sus movimientos.
        Se abren en Excel o Google Sheets. Brasaya solo puede ver los archivos que ella misma crea en tu Drive, nada más.
      </p>

      {message && (
        <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-sm ${message.ok ? "bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-300" : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"}`}>
          {message.text}
        </p>
      )}

      {status === null ? (
        <p className="mt-3 text-sm text-gray-500">Cargando…</p>
      ) : !status.available ? (
        <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">Esta opción todavía no está activa en la plataforma.</p>
      ) : status.connected ? (
        <div className="mt-4 space-y-3">
          <p className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
            <CheckCircle2 className="h-4 w-4 text-green-600" />
            Conectado{status.google_email ? ` a ${status.google_email}` : ""}
          </p>
          {status.last_backup_at && (
            <p className="text-sm text-gray-600 dark:text-gray-300">Última copia: {when(status.last_backup_at)}{status.last_file_name ? ` (${status.last_file_name})` : ""}</p>
          )}
          {status.last_error && (
            <p className="flex items-start gap-2 rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-900 dark:bg-yellow-950/40 dark:text-yellow-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>La última copia falló ({when(status.last_error_at)}): {status.last_error}</span>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button onClick={backupNow} disabled={!!busy} className="inline-flex items-center gap-2 rounded-lg bg-primary-500 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-60">
              <CloudUpload className="h-4 w-4" /> {busy === "copia" ? "Copiando…" : "Hacer una copia ahora"}
            </button>
            <a href="/api/google/drive/connect" className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700">
              Cambiar de cuenta
            </a>
            <button onClick={unplug} disabled={!!busy} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60 dark:text-red-400 dark:hover:bg-red-950/40">
              <Unplug className="h-4 w-4" /> Desconectar
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <a href="/api/google/drive/connect" className="inline-flex items-center gap-2 rounded-lg bg-primary-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-600">
            <HardDrive className="h-4 w-4" /> Conectar Google Drive
          </a>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Te llevamos a Google para que des el permiso con tu cuenta. Puedes quitarlo cuando quieras.</p>
        </div>
      )}
    </section>
  );
}
