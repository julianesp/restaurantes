"use client";

import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { Bike, Clock, MapPin, MessageCircle, Phone, RefreshCw, ShoppingBag, StickyNote, Wallet, X } from "lucide-react";
import { nextStatus, statusLabel, type DeliveryStatus } from "@/lib/delivery-orders";
import type { OrderService } from "@/lib/order-pricing";
import { waNumber } from "@/utils/whatsapp";

interface DeliveryOrder {
  id: string;
  order_number: string;
  service: OrderService;
  customer_name: string;
  customer_phone: string | null;
  address: string | null;
  notes: string | null;
  payment: string | null;
  items: Array<{ id: string; name: string; quantity: number; unitPrice: number; details?: string[] }>;
  subtotal: number;
  delivery_fee: number;
  total: number;
  status: DeliveryStatus;
  created_at: string;
}

type Filter = "active" | "delivered" | "cancelled" | "all";
const FILTERS: Array<{ id: Filter; label: string; match: (s: DeliveryStatus) => boolean }> = [
  { id: "active", label: "En curso", match: (s) => s === "pending" || s === "preparing" || s === "sent" },
  { id: "delivered", label: "Entregados", match: (s) => s === "delivered" },
  { id: "cancelled", label: "Cancelados", match: (s) => s === "cancelled" },
  { id: "all", label: "Todos", match: () => true },
];

const STATUS_STYLE: Record<DeliveryStatus, string> = {
  pending: "bg-yellow-100 text-yellow-900 dark:bg-yellow-950/60 dark:text-yellow-200",
  preparing: "bg-blue-100 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200",
  sent: "bg-purple-100 text-purple-900 dark:bg-purple-950/60 dark:text-purple-200",
  delivered: "bg-green-100 text-green-900 dark:bg-green-950/60 dark:text-green-200",
  cancelled: "bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-200",
};

/** Texto del botón que lleva el pedido al siguiente estado. */
function nextLabel(status: DeliveryStatus, service: OrderService): string | null {
  const next = nextStatus(status);
  if (!next) return null;
  if (next === "preparing") return "Empezar a preparar";
  if (next === "sent") return service === "recoger" ? "Marcar listo para recoger" : "Marcar en camino";
  return "Marcar entregado";
}

const cop = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;
const time = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" });

/**
 * Pedidos a domicilio y para recoger que los clientes envían por WhatsApp (tabla delivery_orders).
 * Se actualiza cada 30 s; cada pedido avanza Nuevo → En preparación → En camino / Listo → Entregado.
 */
export default function DeliveryOrders() {
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<Filter>("active");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/orders/delivery?days=30", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setOrders(await res.json());
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const setStatus = async (order: DeliveryOrder, status: DeliveryStatus) => {
    if (status === "cancelled") {
      const ok = await Swal.fire({
        icon: "warning",
        title: `¿Cancelar el pedido ${order.order_number}?`,
        text: "Avísale al cliente por WhatsApp si no lo van a preparar.",
        showCancelButton: true,
        confirmButtonText: "Sí, cancelar",
        cancelButtonText: "No",
        confirmButtonColor: "#dc2626",
      });
      if (!ok.isConfirmed) return;
    }
    setBusy(order.id);
    try {
      const res = await fetch("/api/orders/delivery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: order.id, status }),
      });
      if (res.ok) setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status } : o)));
    } finally {
      setBusy(null);
    }
  };

  const current = FILTERS.find((f) => f.id === filter)!;
  const shown = orders.filter((o) => current.match(o.status));
  const count = (f: (typeof FILTERS)[number]) => orders.filter((o) => f.match(o.status)).length;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                filter === f.id
                  ? "bg-primary-600 text-white"
                  : "bg-white text-gray-700 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
              }`}
            >
              {f.label} ({count(f)})
            </button>
          ))}
        </div>
        <button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800">
          <RefreshCw className="h-4 w-4" /> Actualizar
        </button>
      </div>

      {loading ? (
        <p className="py-12 text-center text-gray-500 dark:text-gray-400">Cargando pedidos…</p>
      ) : error ? (
        <p role="alert" className="py-12 text-center text-red-600">No se pudieron cargar los pedidos. Toca «Actualizar».</p>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white/60 p-10 text-center dark:border-gray-700 dark:bg-gray-800/40">
          <Bike className="mx-auto mb-3 h-10 w-10 text-gray-400" />
          <p className="font-semibold text-gray-900 dark:text-white">
            {filter === "active" ? "No hay pedidos en curso" : "No hay pedidos aquí"}
          </p>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Cuando un cliente envíe un pedido a domicilio o para recoger desde tu sitio, aparecerá aquí.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((o) => {
            const ServiceIcon = o.service === "recoger" ? ShoppingBag : Bike;
            const label = nextLabel(o.status, o.service);
            const phoneDigits = o.customer_phone?.replace(/\D/g, "") ?? "";
            return (
              <article key={o.id} className="flex flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
                <header className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-lg font-bold text-gray-900 dark:text-white">{o.order_number}</p>
                    <p className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                      <Clock className="h-3.5 w-3.5" /> {time(o.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[o.status]}`}>{statusLabel(o.status, o.service)}</span>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 dark:text-gray-300">
                      <ServiceIcon className="h-3.5 w-3.5" /> {o.service === "recoger" ? "Para recoger" : "Domicilio"}
                    </span>
                  </div>
                </header>

                <div className="mb-3 space-y-1 text-sm text-gray-700 dark:text-gray-200">
                  <p className="font-semibold text-gray-900 dark:text-white">{o.customer_name}</p>
                  {o.customer_phone && (
                    <p className="flex flex-wrap items-center gap-3">
                      <a href={`tel:${phoneDigits}`} className="inline-flex items-center gap-1.5 hover:underline">
                        <Phone className="h-3.5 w-3.5" /> {o.customer_phone}
                      </a>
                      <a href={`https://wa.me/${waNumber(phoneDigits)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-[#128C4B] hover:underline dark:text-[#25D366]">
                        <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                      </a>
                    </p>
                  )}
                  {o.address && <p className="flex gap-1.5"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {o.address}</p>}
                  {o.payment && <p className="flex gap-1.5"><Wallet className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {o.payment}</p>}
                  {o.notes && <p className="flex gap-1.5"><StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {o.notes}</p>}
                </div>

                <ul className="mb-3 space-y-1.5 border-t border-gray-100 pt-3 text-sm dark:border-gray-700">
                  {o.items.map((i) => (
                    <li key={i.id}>
                      <div className="flex justify-between gap-3">
                        <span className="text-gray-900 dark:text-white"><strong>{i.quantity}×</strong> {i.name}</span>
                        <span className="tabular-nums text-gray-600 dark:text-gray-300">{cop(i.unitPrice * i.quantity)}</span>
                      </div>
                      {i.details?.map((d) => <p key={d} className="pl-6 text-xs text-gray-500 dark:text-gray-400">{d}</p>)}
                    </li>
                  ))}
                </ul>

                <dl className="mb-4 space-y-0.5 border-t border-gray-100 pt-2 text-sm dark:border-gray-700">
                  {o.delivery_fee > 0 && (
                    <div className="flex justify-between text-gray-600 dark:text-gray-300"><dt>Envío</dt><dd className="tabular-nums">{cop(o.delivery_fee)}</dd></div>
                  )}
                  <div className="flex justify-between text-base font-bold text-gray-900 dark:text-white"><dt>Total</dt><dd className="tabular-nums">{cop(o.total)}</dd></div>
                </dl>

                {(label || o.status !== "cancelled") && o.status !== "delivered" && (
                  <div className="mt-auto flex gap-2">
                    {label && (
                      <button
                        type="button"
                        disabled={busy === o.id}
                        onClick={() => setStatus(o, nextStatus(o.status)!)}
                        className="btn-press flex-1 rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
                      >
                        {label}
                      </button>
                    )}
                    {o.status !== "cancelled" && (
                      <button
                        type="button"
                        disabled={busy === o.id}
                        onClick={() => setStatus(o, "cancelled")}
                        aria-label={`Cancelar pedido ${o.order_number}`}
                        className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-60 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
