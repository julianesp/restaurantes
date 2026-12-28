"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { UtensilsCrossed, ArrowRight, Users } from "lucide-react";
import MyOrders from "@/components/mesero/MyOrders";
import { useWaiterSession } from "@/components/mesero/WaiterSession";
import { useTables } from "@/components/tables/useTables";

/** Si el restaurante todavía no creó sus mesas en el panel, se muestran del 1 al 12. */
const DEFAULT_TABLES = Array.from({ length: 12 }, (_, i) => ({ table_number: i + 1, capacity: 0, occupied: false }));

export default function MeseroHomePage() {
  const router = useRouter();
  const { session } = useWaiterSession();
  const headers = useCallback((): Record<string, string> => (session.token ? { "X-Waiter-Token": session.token } : {}), [session.token]);
  const { tables, toggle } = useTables(headers);
  const [selected, setSelected] = useState<number | null>(null);
  const [otherTable, setOtherTable] = useState("");

  const managed = !!tables && tables.length > 0;
  const grid = managed ? tables : DEFAULT_TABLES;
  const current = grid.find((t) => t.table_number === selected);
  const occupiedCount = managed ? tables.filter((t) => t.occupied).length : 0;

  const goToTable = (tableId: number) => {
    router.push(`/mesero/mesa/${tableId}`);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-orange-50 dark:from-gray-900 dark:to-gray-800 flex flex-col items-center justify-start pt-12 px-4 pb-16">
      {/* Header */}
      <div className="text-center mb-10">
        <div className="w-16 h-16 bg-gradient-to-br from-primary-500 to-orange-500 rounded-full flex items-center justify-center mx-auto mb-4 shadow-lg">
          <UtensilsCrossed className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
          Panel del Mesero
        </h1>
        <p className="text-gray-600 dark:text-gray-400">
          Selecciona la mesa para tomar el pedido
        </p>
      </div>

      {/* Pedidos que este mesero envió a cocina y su estado */}
      <MyOrders />

      {managed && (
        <p className="mb-3 flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-green-500" />{tables.length - occupiedCount} {tables.length - occupiedCount === 1 ? "libre" : "libres"}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-500" />{occupiedCount} {occupiedCount === 1 ? "ocupada" : "ocupadas"}</span>
        </p>
      )}

      {/* Grid de mesas */}
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-4 w-full max-w-lg mb-8">
        {grid.map(({ table_number: num, occupied, capacity }) => (
          <button
            key={num}
            onClick={() => setSelected(num)}
            aria-label={`Mesa ${num}${managed ? (occupied ? ", ocupada" : ", libre") : ""}`}
            className={`relative aspect-square rounded-2xl font-bold text-xl shadow transition-all flex flex-col items-center justify-center gap-1 border-2 ${
              selected === num
                ? "bg-primary-500 text-white border-primary-600 scale-105 shadow-lg"
                : occupied
                  ? "bg-red-50 dark:bg-red-950/40 text-gray-800 dark:text-white border-red-300 dark:border-red-800"
                  : "bg-white dark:bg-gray-800 text-gray-800 dark:text-white border-gray-200 dark:border-gray-700 hover:border-primary-400 hover:shadow-md"
            }`}
          >
            {managed && (
              <span className={`absolute right-2 top-2 h-2.5 w-2.5 rounded-full ${occupied ? "bg-red-500" : "bg-green-500"}`} aria-hidden />
            )}
            <span className="text-2xl font-extrabold">{num}</span>
            <span className="text-xs font-medium opacity-70">
              {managed ? (occupied ? "Ocupada" : "Libre") : "Mesa"}
            </span>
            {capacity > 0 && (
              <span className="flex items-center gap-0.5 text-[10px] font-medium opacity-60"><Users className="h-3 w-3" />{capacity}</span>
            )}
          </button>
        ))}
      </div>

      {/* Mesas con otro número (barra, terraza...) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const n = parseInt(otherTable, 10);
          if (n >= 1 && n <= 999) goToTable(n);
        }}
        className="mb-8 flex items-center gap-2"
      >
        <input
          type="number" min={1} max={999} value={otherTable} onChange={(e) => setOtherTable(e.target.value)}
          placeholder="Otra mesa"
          aria-label="Número de otra mesa"
          className="w-32 rounded-xl border border-gray-300 bg-white px-3 py-2 text-center font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        />
        <button type="submit" disabled={!otherTable} className="rounded-xl bg-gray-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-gray-900">
          Ir
        </button>
      </form>

      {/* Acciones de la mesa elegida */}
      {selected && (
        <div className="flex flex-col items-center gap-3">
          <button
            onClick={() => goToTable(selected)}
            className="flex items-center gap-3 bg-primary-500 hover:bg-primary-600 text-white px-8 py-4 rounded-2xl font-bold text-lg shadow-xl transition-all animate-in fade-in slide-in-from-bottom-4"
          >
            <UtensilsCrossed className="w-5 h-5" />
            Tomar pedido — Mesa {selected}
            <ArrowRight className="w-5 h-5" />
          </button>
          {managed && current && (
            <button
              onClick={() => toggle(selected, !current.occupied)}
              className={`rounded-xl border-2 px-5 py-2.5 text-sm font-semibold transition-colors ${
                current.occupied
                  ? "border-green-500 text-green-700 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-950/40"
                  : "border-red-400 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
              }`}
            >
              {current.occupied ? `Mesa ${selected} quedó libre` : `Marcar mesa ${selected} ocupada`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
