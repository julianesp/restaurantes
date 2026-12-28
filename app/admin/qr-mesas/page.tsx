"use client";

import { useState, useEffect } from "react";
import { UtensilsCrossed, QrCode, Printer, Plus, Trash2 } from "lucide-react";
import Swal from "sweetalert2";
import { useTables } from "@/components/tables/useTables";
import TableOccupancyStrip from "@/components/tables/TableOccupancyStrip";
import OrdersBoard from "@/components/kitchen/OrdersBoard";
import { QRCodeSVG } from "qrcode.react";

// El QR apunta al subdominio del restaurante desde el que se está administrando
const getBaseUrl = () =>
  typeof window !== "undefined" ? window.location.origin : process.env.NEXT_PUBLIC_BASE_URL || "";

/** Mesas que guardaba la versión anterior de esta página en el navegador (se pasan al servidor una vez). */
const LEGACY_TABLES_KEY = "qr_tables";

export default function MesasPedidosPage() {
  const [tab, setTab] = useState<"pedidos" | "qr">("pedidos");
  const { tables: tableRows, reload, toggle } = useTables();
  const [newTableNum, setNewTableNum] = useState("");
  const [busy, setBusy] = useState(false);
  const tables = tableRows ?? [];
  const occupiedCount = tables.filter((t) => t.occupied).length;

  const create = async (numbers: number[]) => {
    setBusy(true);
    try {
      const res = await fetch("/api/tables", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ numbers }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        Swal.fire({ icon: "error", title: "No se pudo", text: data.error || "No se pudo crear la mesa", confirmButtonColor: "rgb(var(--primary-500))" });
      }
      await reload();
    } finally {
      setBusy(false);
    }
  };

  // Antes las mesas vivían solo en este navegador: si el servidor no tiene ninguna, se importan
  useEffect(() => {
    if (tableRows === null || tableRows.length > 0) return;
    let saved: unknown = null;
    try { saved = JSON.parse(localStorage.getItem(LEGACY_TABLES_KEY) || "null"); } catch { /* sin datos */ }
    if (Array.isArray(saved) && saved.length > 0) {
      create(saved.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= 999)).then(() => {
        try { localStorage.removeItem(LEGACY_TABLES_KEY); } catch { /* sin almacenamiento */ }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableRows]);

  const addTable = () => {
    const num = parseInt(newTableNum);
    if (!num || num < 1 || num > 999) return;
    setNewTableNum("");
    if (tables.some((t) => t.table_number === num)) return;
    create([num]);
  };

  const removeTable = async (num: number) => {
    const ok = await Swal.fire({
      title: `¿Eliminar la mesa ${num}?`, text: "Su QR impreso seguirá abriendo el menú, pero la mesa ya no aparecerá para reservar ni para el mesero.",
      icon: "warning", showCancelButton: true, confirmButtonText: "Sí, eliminar", cancelButtonText: "Cancelar",
      confirmButtonColor: "rgb(var(--primary-500))", reverseButtons: true,
    });
    if (!ok.isConfirmed) return;
    await fetch(`/api/tables?n=${num}`, { method: "DELETE" });
    await reload();
  };

  const printQR = (tableId: number) => {
    const win = window.open("", "_blank");
    if (!win) return;
    const url = `${getBaseUrl()}/mesa/${tableId}`;
    win.document.write(`
      <html><head><title>QR Mesa ${tableId}</title>
      <style>body{font-family:sans-serif;text-align:center;padding:40px}h2{margin-bottom:8px}p{color:#666;margin-bottom:20px}img{width:220px;height:220px}</style>
      </head><body>
      <h2>Mesa ${tableId}</h2>
      <p>Escanea para pedir</p>
      <img src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(url)}" />
      <p style="margin-top:16px;font-size:12px;color:#999">${url}</p>
      <script>window.onload=()=>window.print()</script>
      </body></html>
    `);
    win.document.close();
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-1">
              Mesas
            </h1>
            <p className="text-gray-600 dark:text-gray-400">
              Pedidos en tiempo real · mesas libres y ocupadas · QR por mesa
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6">
          <button onClick={() => setTab("pedidos")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all ${tab === "pedidos" ? "bg-primary-500 text-white" : "bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"}`}>
            <UtensilsCrossed className="w-4 h-4" />
            Pedidos activos
          </button>
          <button onClick={() => setTab("qr")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all ${tab === "qr" ? "bg-primary-500 text-white" : "bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"}`}>
            <QrCode className="w-4 h-4" />
            Códigos QR
          </button>
        </div>

        {/* TAB QR */}
        {tab === "qr" && (
          <div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
              Agrega las mesas de tu restaurante, imprime cada QR y pégalo en la mesa correspondiente.
            </p>

            {/* Agregar mesa */}
            <div className="flex items-center gap-2 mb-6">
              <input
                type="number"
                min={1}
                max={999}
                value={newTableNum}
                onChange={e => setNewTableNum(e.target.value)}
                onKeyDown={e => e.key === "Enter" && addTable()}
                placeholder="Nº de mesa"
                className="w-32 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:outline-none text-center font-bold"
              />
              <button
                onClick={addTable}
                disabled={!newTableNum || busy}
                className="flex items-center gap-2 bg-primary-500 hover:bg-primary-600 disabled:opacity-40 text-white px-4 py-2 rounded-lg font-semibold text-sm transition-colors"
              >
                <Plus className="w-4 h-4" />
                Agregar mesa
              </button>
              <span className="text-xs text-gray-400 dark:text-gray-500">{tables.length} mesa{tables.length !== 1 ? "s" : ""}</span>
            </div>

            {tables.length === 0 ? (
              <div className="text-center py-16 bg-white dark:bg-gray-800 rounded-2xl border border-dashed border-gray-300 dark:border-gray-600">
                <QrCode className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
                <p className="text-gray-500 dark:text-gray-400 font-medium">{tableRows === null ? "Cargando mesas…" : "No hay mesas configuradas"}</p>
                {tableRows !== null && (
                  <>
                    <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">Agrega el número de una mesa para generar su QR, o crea varias de una vez</p>
                    <button onClick={() => create(Array.from({ length: 12 }, (_, i) => i + 1))} disabled={busy} className="mt-4 rounded-lg bg-primary-500 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-50">
                      Crear mesas de la 1 a la 12
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {tables.map(({ table_number: tableId, occupied }) => {
                  const url = `${getBaseUrl()}/mesa/${tableId}`;
                  return (
                    <div key={tableId} className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 p-4 flex flex-col items-center gap-3 relative group">
                      <button
                        onClick={() => removeTable(tableId)}
                        title="Eliminar mesa"
                        aria-label={`Eliminar mesa ${tableId}`}
                        className="absolute top-2 right-2 p-1 rounded-full text-gray-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all md:opacity-0 md:group-hover:opacity-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <p className="font-bold text-gray-900 dark:text-white text-sm">Mesa {tableId}</p>
                      <QRCodeSVG value={url} size={100} bgColor="#ffffff" fgColor="#1a1a1a" level="M" />
                      <button
                        onClick={() => printQR(tableId)}
                        className="flex items-center gap-1 text-xs text-primary-600 dark:text-primary-400 hover:underline font-medium"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Imprimir
                      </button>
                      <button
                        onClick={() => toggle(tableId, !occupied)}
                        className={`w-full rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${occupied ? "bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-300" : "bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-300"}`}
                      >
                        {occupied ? "Ocupada · liberar" : "Libre · ocupar"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB PEDIDOS: el mismo tablero que usa la cocina (/cocina) */}
        {tab === "pedidos" && (
          <>
            {tables.length > 0 && (
              <TableOccupancyStrip tables={tables} occupiedCount={occupiedCount} onToggle={toggle} />
            )}
            <OrdersBoard />
          </>
        )}
      </div>
    </div>
  );
}
