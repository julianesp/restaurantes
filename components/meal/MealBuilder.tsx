"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Minus, Plus, ShoppingBag, MessageCircle, UtensilsCrossed } from "lucide-react";
import { useBranding } from "@/context/TenantContext";
import SteamingPlate from "@/components/SteamingPlate";
import { useCart } from "@/context/CartContext";
import { waNumber } from "@/utils/whatsapp";
import {
  cop, defaultSelection, encodeSelection, mealOrderMessage, orderPath, priceSelection, selectionDetails, NONE_OPTION,
  MEAL_NOTE_MAX, mealNotesText,
  type DailyMeal, type MealSection, type MealSelection,
} from "@/lib/daily-meal";

const HINT: Record<MealSection["mode"], string> = {
  included: "Incluido",
  one: "Elige una",
  optional: "Opcional · elige una",
  many: "Puedes elegir varias",
};

const SERVICES = ["Domicilio", "Para recoger", "Para comer en el local"] as const;

/** Foto de una opción, o un ícono si el restaurante aún no la subió. */
function OptionPhoto({ src, alt }: { src: string | null; alt: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} loading="lazy" className="aspect-[4/3] w-full object-cover" />
  ) : (
    <span className="flex aspect-[4/3] w-full items-center justify-center bg-primary-50 text-primary-600 dark:bg-primary-950/40 dark:text-primary-300">
      <UtensilsCrossed className="h-7 w-7" aria-hidden />
    </span>
  );
}

// El cliente arma su almuerzo con fotos y lo manda al carrito o directo por WhatsApp.
// El precio se recalcula en el servidor al abrir el enlace del pedido (/hoy/pedido).
/** Plato armado listo para el pedido de una mesa (QR): mismo formato que el del carrito. */
export interface BuiltMeal {
  id: string;
  name: string;
  description: string;
  price: string;
  category: string;
  image?: string;
  /** Lo que el comensal pidió por parte del plato ("Bebida: aromática") */
  note?: string;
}

/**
 * `onAddToTable`: modo mesa (QR). Sin WhatsApp ni "cómo lo quieres": el plato armado se suma al
 * pedido de la mesa que se envía a la cocina.
 */
export default function MealBuilder({ meal, onAddToTable }: { meal: DailyMeal; onAddToTable?: (item: BuiltMeal, quantity: number) => void }) {
  const branding = useBranding();
  const { addToCart } = useCart();
  const [selection, setSelection] = useState<MealSelection>(() => defaultSelection(meal));
  const [quantity, setQuantity] = useState(1);
  const [service, setService] = useState<(typeof SERVICES)[number]>("Domicilio");
  const [added, setAdded] = useState(false);

  const priced = useMemo(() => priceSelection(meal, selection), [meal, selection]);
  // Lo que el comensal pide en cada parte con sus palabras ("aromática", "poquito arroz")
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [noteOpen, setNoteOpen] = useState<Record<string, boolean>>({});

  // "Sin sopa", "Sin principio"…: quita esa parte del plato (no cambia el precio)
  const toggleRemoved = (section: MealSection) => {
    setAdded(false);
    setSelection((prev) => {
      const removed = (prev[section.id] ?? []).includes(NONE_OPTION);
      return { ...prev, [section.id]: removed ? (section.mode === "one" ? [section.options[0].id] : []) : [NONE_OPTION] };
    });
  };

  const toggle = (section: MealSection, optionId: string) => {
    setAdded(false);
    setSelection((prev) => {
      const current = prev[section.id] ?? [];
      if (section.mode === "included") {
        // Incluido: todo va, salvo lo que el cliente quite ("sin frijoles"). Vacío = todo.
        const all = section.options.map((o) => o.id);
        const kept = current.length ? current : all;
        const next = kept.includes(optionId) ? kept.filter((id) => id !== optionId) : [...kept, optionId];
        return { ...prev, [section.id]: next.length === 0 ? [NONE_OPTION] : next.length === all.length ? [] : all.filter((id) => next.includes(id)) };
      }
      const has = current.includes(optionId);
      let next: string[];
      if (section.mode === "one") next = [optionId];
      else if (section.mode === "optional") next = has ? [] : [optionId];
      else next = has ? current.filter((id) => id !== optionId) : [...current, optionId];
      return { ...prev, [section.id]: next };
    });
  };

  const photoFor = () => {
    if (meal.image) return meal.image;
    if (!priced.ok) return undefined;
    return priced.lines.flatMap((l) => l.options).find((o) => o.image)?.image ?? undefined;
  };

  const addToOrder = () => {
    if (!priced.ok) return;
    const note = mealNotesText(meal, notes);
    const details = [...selectionDetails(priced.lines), ...(note ? [`Nota: ${note}`] : [])];
    const item = {
      id: `meal:${meal.id}:${encodeSelection(selection)}`,
      name: meal.name,
      description: details.join(" · "),
      price: cop(priced.unitPrice),
      category: "Almuerzo del día",
      image: photoFor(),
      details,
      url: `${window.location.origin}${orderPath(meal.id, selection, 1)}`,
    };
    if (onAddToTable) {
      onAddToTable({ id: item.id, name: item.name, description: item.description, price: item.price, category: item.category, image: item.image, note }, quantity);
      setQuantity(1);
      setNotes({});
      setNoteOpen({});
    } else {
      for (let i = 0; i < quantity; i++) addToCart(item);
    }
    setAdded(true);
  };

  const sendWhatsApp = () => {
    if (!priced.ok || !branding.whatsapp) return;
    const text = mealOrderMessage({
      restaurant: branding.name,
      meal,
      lines: priced.lines,
      unitPrice: priced.unitPrice,
      quantity,
      service,
      url: `${window.location.origin}${orderPath(meal.id, selection, quantity)}`,
      notes: mealNotesText(meal, notes),
    });
    window.open(`https://wa.me/${waNumber(branding.whatsapp)}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  return (
    <article className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
      <header className="relative flex flex-col gap-4 border-b border-gray-100 p-5 pt-12 sm:flex-row sm:items-center sm:p-6 sm:pt-12 dark:border-gray-800">
        <SteamingPlate className="absolute right-4 top-4 z-10" />
        {meal.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={meal.image} alt={meal.name} className="h-40 w-full rounded-2xl object-cover sm:h-28 sm:w-40" />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-bold text-gray-950 dark:text-white">{meal.name}</h2>
          {meal.description && <p className="mt-1 text-gray-600 dark:text-gray-300">{meal.description}</p>}
          <p className="mt-2 text-lg font-semibold tabular-nums text-primary-700 dark:text-primary-400">Desde {cop(meal.price)}</p>
        </div>
      </header>

      <div className="space-y-7 p-5 sm:p-6">
        {meal.sections.map((section) => {
          const chosen = selection[section.id] ?? [];
          const removed = chosen.includes(NONE_OPTION);
          const sinLabel = `Sin ${section.title.charAt(0).toLowerCase()}${section.title.slice(1)}`;
          return (
            <section key={section.id} aria-labelledby={`sec-${meal.id}-${section.id}`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 id={`sec-${meal.id}-${section.id}`} className="text-lg font-semibold text-gray-950 dark:text-white">{section.title}</h3>
                <span className="flex items-center gap-2">
                  {!removed && <span className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{HINT[section.mode]}</span>}
                  {/* Quitar esta parte del plato: "Sin sopa", "Sin principio", "Sin jugo" */}
                  <button
                    type="button"
                    onClick={() => toggleRemoved(section)}
                    aria-pressed={removed}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      removed
                        ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900"
                        : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                    }`}
                  >
                    {removed ? `✓ ${sinLabel}` : sinLabel}
                  </button>
                </span>
              </div>
              {removed ? (
                <p className="rounded-2xl border border-dashed border-gray-300 px-4 py-3 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
                  {sinLabel}. Toca el botón otra vez si sí la quiere.
                </p>
              ) : (
              <div
                role={section.mode === "many" || section.mode === "included" ? "group" : "radiogroup"}
                aria-labelledby={`sec-${meal.id}-${section.id}`}
                className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
              >
                {section.options.map((o) => {
                  const included = section.mode === "included";
                  // Incluido: marcado salvo que el cliente lo haya quitado
                  const selected = included ? chosen.length === 0 || chosen.includes(o.id) : chosen.includes(o.id);
                  const body = (
                    <>
                      <span className="relative block">
                        <OptionPhoto src={o.image} alt={o.name} />
                        {selected && !included && (
                          <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-primary-600 text-white shadow">
                            <Check className="h-4 w-4" />
                          </span>
                        )}
                        {included && !selected && (
                          <span className="absolute inset-0 flex items-center justify-center bg-white/70 text-sm font-bold text-gray-900 dark:bg-gray-950/70 dark:text-white">
                            Sin {o.name.charAt(0).toLowerCase() + o.name.slice(1)}
                          </span>
                        )}
                      </span>
                      <span className="block px-3 py-2.5 text-left">
                        <span className="block text-sm font-semibold leading-snug text-gray-900 dark:text-white">{o.name}</span>
                        {o.extra > 0 && <span className="block text-xs font-medium tabular-nums text-primary-700 dark:text-primary-400">+{cop(o.extra)}</span>}
                      </span>
                    </>
                  );
                  const frame = `block overflow-hidden rounded-2xl border bg-white transition-[box-shadow,border-color] dark:bg-gray-900 ${
                    selected && !included
                      ? "border-primary-600 ring-2 ring-primary-600"
                      : included && !selected
                        ? "border-dashed border-gray-300 opacity-80 dark:border-gray-600"
                        : "border-gray-200 dark:border-gray-700"
                  }`;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role={section.mode === "one" || section.mode === "optional" ? "radio" : "checkbox"}
                      title={included ? (selected ? `Tocar para quitar: sin ${o.name.toLowerCase()}` : "Tocar para ponerlo otra vez") : undefined}
                      aria-checked={selected}
                      onClick={() => toggle(section, o.id)}
                      className={`${frame} hover:border-primary-400`}
                    >
                      {body}
                    </button>
                  );
                })}
              </div>
              )}
              {section.mode === "included" && !removed && (
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Toca lo que no quiera para quitarlo.</p>
              )}
              {/* Lo que pide el comensal con sus palabras para esta parte ("aromática", "poquito arroz") */}
              {noteOpen[section.id] || notes[section.id] ? (
                <input
                  type="text"
                  value={notes[section.id] ?? ""}
                  maxLength={MEAL_NOTE_MAX}
                  autoFocus={!notes[section.id]}
                  onChange={(e) => { setAdded(false); setNotes((prev) => ({ ...prev, [section.id]: e.target.value })); }}
                  aria-label={`Lo que pide para ${section.title}`}
                  placeholder={`¿Qué pide de ${section.title.toLowerCase()}? Ej: aromática, agua, poquito arroz`}
                  className="mt-3 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setNoteOpen((prev) => ({ ...prev, [section.id]: true }))}
                  className="mt-2 text-sm font-medium text-primary-700 hover:underline dark:text-primary-400"
                >
                  + Escribir lo que pide
                </button>
              )}
            </section>
          );
        })}
      </div>

      {/* Resumen y envío */}
      <footer className="space-y-4 border-t border-gray-100 bg-gray-50 p-5 sm:p-6 dark:border-gray-800 dark:bg-gray-950/40">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Cantidad</span>
            <div className="flex items-center rounded-full border border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900">
              <button type="button" aria-label="Uno menos" onClick={() => { setQuantity((q) => Math.max(1, q - 1)); setAdded(false); }} className="p-2.5 text-gray-700 dark:text-gray-200">
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-8 text-center font-semibold tabular-nums text-gray-900 dark:text-white" aria-live="polite">{quantity}</span>
              <button type="button" aria-label="Uno más" onClick={() => { setQuantity((q) => Math.min(50, q + 1)); setAdded(false); }} className="p-2.5 text-gray-700 dark:text-gray-200">
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          <p className="text-right">
            <span className="block text-xs text-gray-500 dark:text-gray-400">Total</span>
            <span className="text-2xl font-bold tabular-nums text-gray-950 dark:text-white">{priced.ok ? cop(priced.unitPrice * quantity) : "—"}</span>
          </p>
        </div>

        {branding.whatsapp && !onAddToTable && (
          <div role="radiogroup" aria-label="¿Cómo lo quieres?" className="flex flex-wrap gap-2">
            {SERVICES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={service === s}
                onClick={() => setService(s)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  service === s ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900" : "bg-white text-gray-700 ring-1 ring-gray-300 hover:bg-gray-100 dark:bg-gray-900 dark:text-gray-200 dark:ring-gray-700"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {!priced.ok && <p className="text-sm text-red-600 dark:text-red-400">{priced.error}</p>}

        <div className="grid gap-2 sm:grid-cols-2">
          {branding.whatsapp && !onAddToTable && (
            <button type="button" onClick={sendWhatsApp} disabled={!priced.ok} className="btn-press inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 font-semibold text-white hover:bg-[#1ebe5b] disabled:opacity-50">
              <MessageCircle className="h-5 w-5" /> Pedir por WhatsApp
            </button>
          )}
          <button type="button" onClick={addToOrder} disabled={!priced.ok} className={`btn-press inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-3 font-semibold text-white hover:bg-primary-700 disabled:opacity-50 ${branding.whatsapp && !onAddToTable ? "" : "sm:col-span-2"}`}>
            <ShoppingBag className="h-5 w-5" /> {onAddToTable ? "Agregar al pedido de la mesa" : "Agregar al pedido"}
          </button>
        </div>
        {added && (
          <p className="text-center text-sm text-gray-700 dark:text-gray-300" role="status">
            Listo, quedó en {onAddToTable ? "el pedido de la mesa" : "tu pedido"}.{" "}
            {!onAddToTable && <Link href="/checkout" className="font-semibold text-primary-700 underline-offset-2 hover:underline dark:text-primary-400">Ver mi pedido</Link>}
          </p>
        )}
        {!onAddToTable && (
          <p className="text-center text-xs text-gray-500 dark:text-gray-400">
            Al pedir por WhatsApp le llega al restaurante tu plato armado con un enlace para verlo con fotos.
          </p>
        )}
      </footer>
    </article>
  );
}
