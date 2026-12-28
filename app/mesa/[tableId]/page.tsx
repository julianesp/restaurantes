"use client";

import { useParams } from "next/navigation";
import { flyToCart } from "@/lib/fly-to-cart";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ShoppingCart, Plus, Minus, Send, Star, UtensilsCrossed, X } from "lucide-react";
import ModalPortal from "@/components/ModalPortal";
import SteamingPlate from "@/components/SteamingPlate";
import MealBuilder, { type BuiltMeal } from "@/components/meal/MealBuilder";
import { useBranding } from "@/context/TenantContext";
import { foodEmoji } from "@/lib/food-emoji";
import type { DailyMeal } from "@/lib/daily-meal";

// Pedido desde el QR de la mesa: el comensal ve el almuerzo del día (lo arma con fotos), los platos
// del día y la carta, y lo que elige cae a la "bandeja" de la mesa como íconos. El pedido va a la
// cocina; el servidor recalcula nombres y precios y rechaza lo que la cocina marcó "se acabó".

interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: string;
  category: string;
  image?: string;
}

interface OrderItem extends MenuItem {
  quantity: number;
  /** Lo que pidió el comensal para ese plato ("Bebida: aromática") */
  note?: string;
  /** Línea del pedido: el mismo almuerzo con otra nota es otra línea */
  key: string;
}

interface DailySpecial extends MenuItem {
  available: boolean;
}

/** Un ícono de la bandeja: cada unidad pedida, con una clave estable para su animación de entrada. */
interface TrayIcon {
  key: string;
  emoji: string;
  name: string;
}

const MEAL_TAB = "almuerzo";
const SPECIALS_TAB = "especiales";
const MAX_TRAY_ICONS = 14;

const priceOf = (price: string) => parseFloat(String(price).replace(/[$.,\s]/g, "")) || 0;

export default function TableOrderPage() {
  const params = useParams();
  const tableId = params.tableId as string;
  const branding = useBranding();
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [dailySpecials, setDailySpecials] = useState<DailySpecial[]>([]);
  const [meals, setMeals] = useState<DailyMeal[]>([]);
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [orderSent, setOrderSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [menuRes, specialsRes, mealsRes] = await Promise.all([
        fetch("/api/menu/full", { cache: "no-store" }),
        fetch("/api/daily-specials", { cache: "no-store" }),
        fetch("/api/daily-meals", { cache: "no-store" }),
      ]);

      if (menuRes.ok) {
        const categories = await menuRes.json();
        const allItems: MenuItem[] = [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        categories.forEach((cat: any) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          cat.items?.forEach((item: any) => {
            allItems.push({
              id: item.id,
              name: item.name,
              description: item.description,
              price: item.price,
              category: cat.name,
              image: item.image,
            });
          });
        });
        setMenuItems(allItems);
      }
      if (specialsRes.ok) {
        const specials: DailySpecial[] = await specialsRes.json();
        setDailySpecials(specials.filter((s) => s.available && s.price));
      }
      if (mealsRes.ok) {
        const list: DailyMeal[] = await mealsRes.json();
        setMeals(Array.isArray(list) ? list.filter((m) => m.available) : []);
      }
    } catch (err) {
      console.error("Error loading menu:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    // Si la cocina marca un plato agotado, desaparece sin recargar la página
    const id = setInterval(loadAll, 60_000);
    return () => clearInterval(id);
  }, [loadAll]);

  const addToOrder = (item: MenuItem & { note?: string }, quantity = 1) => {
    setError("");
    const key = `${item.id}|${item.note ?? ""}`;
    setOrderItems((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) {
        return prev.map((i) => (i.key === key ? { ...i, quantity: i.quantity + quantity } : i));
      }
      return [...prev, { ...item, quantity, key }];
    });
  };

  const addMeal = (meal: BuiltMeal, quantity: number) => addToOrder(meal, quantity);

  const updateQuantity = (key: string, quantity: number) => {
    setOrderItems((prev) =>
      quantity <= 0 ? prev.filter((i) => i.key !== key) : prev.map((i) => (i.key === key ? { ...i, quantity } : i))
    );
  };

  const total = orderItems.reduce((sum, item) => sum + priceOf(item.price) * item.quantity, 0);
  const units = orderItems.reduce((sum, item) => sum + item.quantity, 0);

  // Bandeja: un ícono por unidad, en el orden en que se agregaron
  const tray: TrayIcon[] = useMemo(
    () =>
      orderItems.flatMap((item) =>
        Array.from({ length: item.quantity }, (_, n) => ({
          key: `${item.key}#${n}`,
          emoji: foodEmoji(item.name, item.category),
          name: item.name,
        }))
      ),
    [orderItems]
  );

  const sendOrder = async () => {
    if (orderItems.length === 0 || sending) return;
    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/orders/table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableId,
          items: orderItems.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, ...(i.note ? { note: i.note } : {}) })),
        }),
      });
      if (response.ok) {
        setOrderSent(true);
        setTimeout(() => {
          setOrderItems([]);
          setOrderSent(false);
          setShowCart(false);
        }, 3000);
      } else {
        const data = await response.json().catch(() => ({}));
        setError(data.error || "No se pudo enviar el pedido. Intenta de nuevo.");
        loadAll();
      }
    } catch {
      setError("No se pudo enviar el pedido. Revisa la conexión e intenta de nuevo.");
    } finally {
      setSending(false);
    }
  };

  const menuCategories = [...new Set(menuItems.map((i) => i.category))];
  const categories = [
    ...(meals.length > 0 ? [MEAL_TAB] : []),
    ...(dailySpecials.length > 0 ? [SPECIALS_TAB] : []),
    "all",
    ...menuCategories,
  ];
  // Por defecto abre lo de hoy: el almuerzo, si no los platos del día, si no toda la carta
  const current = selectedCategory && categories.includes(selectedCategory) ? selectedCategory : categories[0];

  const filteredItems: MenuItem[] =
    current === SPECIALS_TAB
      ? dailySpecials
      : current === "all"
        ? menuItems
        : menuItems.filter((i) => i.category === current);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-900 dark:to-primary-950">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-primary-500 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-300">Cargando menú...</p>
        </div>
      </div>
    );
  }

  const tabLabel = (cat: string) =>
    cat === MEAL_TAB ? (meals.length === 1 ? meals[0].name : "Almuerzo de hoy") : cat === SPECIALS_TAB ? "Platos del día" : cat === "all" ? "Toda la carta" : cat;

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-900 dark:to-primary-950 pb-36">
      {/* Header */}
      <div className="bg-white dark:bg-gray-800 shadow-lg sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Mesa {tableId}</h1>
              <p className="text-sm text-gray-600 dark:text-gray-400">{branding.name}</p>
            </div>
            <button
              onClick={() => setShowCart(true)}
              data-order-cart
              aria-label={`Ver el pedido de la mesa (${units} ${units === 1 ? "plato" : "platos"})`}
              className="relative bg-primary-500 hover:bg-primary-600 text-white p-3 rounded-full shadow-lg transition-all"
            >
              <ShoppingCart className="w-6 h-6" />
              {units > 0 && (
                <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center">
                  {units}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Categories */}
      <div className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-[72px] z-10">
        <div className="max-w-7xl mx-auto px-4 py-3">
          <div className="flex gap-2 overflow-x-auto">
            {categories.map((cat) => {
              const today = cat === MEAL_TAB || cat === SPECIALS_TAB;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  aria-pressed={current === cat}
                  className={`px-4 py-2 rounded-full whitespace-nowrap font-medium transition-all flex items-center gap-1.5 ${
                    current === cat
                      ? today
                        ? "bg-yellow-400 text-gray-950"
                        : "bg-primary-500 text-white"
                      : "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600"
                  }`}
                >
                  {cat === MEAL_TAB && <UtensilsCrossed className="w-3.5 h-3.5" />}
                  {cat === SPECIALS_TAB && <Star className="w-3.5 h-3.5" />}
                  {tabLabel(cat)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6">
        {current === MEAL_TAB ? (
          // Almuerzo del día: el comensal lo arma con fotos y se suma al pedido de la mesa
          <div className="mx-auto max-w-4xl space-y-6">
            {meals.map((meal) => (
              <MealBuilder key={meal.id} meal={meal} onAddToTable={addMeal} />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <p className="py-16 text-center text-gray-500 dark:text-gray-400">No hay platos en esta sección por ahora.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredItems.map((item) => {
              const isSpecial = current === SPECIALS_TAB;
              return (
                <div
                  key={item.id}
                  className={`relative bg-white dark:bg-gray-800 rounded-xl shadow-lg overflow-hidden hover:shadow-xl transition-all ${
                    isSpecial ? "border-2 border-yellow-400 dark:border-yellow-500" : ""
                  }`}
                >
                  {isSpecial && <SteamingPlate className="absolute right-2 top-2 z-10" />}
                  {item.image ? (
                    <div className="h-48 bg-gradient-to-br from-primary-100 to-secondary-100 dark:from-primary-900/30 dark:to-secondary-900/30 flex items-center justify-center overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                    </div>
                  ) : isSpecial ? (
                    <div className="h-12" aria-hidden />
                  ) : null}
                  <div className="p-4">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-1">
                      <span className="mr-1.5" aria-hidden>{foodEmoji(item.name, item.category)}</span>
                      {item.name}
                    </h3>
                    {item.description && (
                      <p className="text-sm text-gray-600 dark:text-gray-400 mb-3 line-clamp-2">{item.description}</p>
                    )}
                    <div className="flex items-center justify-between">
                      <span className={`text-2xl font-bold ${isSpecial ? "text-yellow-600 dark:text-yellow-400" : "text-primary-500"}`}>
                        {item.price}
                      </span>
                      <button
                        onClick={(e) => {
                          flyToCart(e.currentTarget, item.image ?? null, "[data-order-tray]");
                          addToOrder(item);
                        }}
                        className={`text-white px-4 py-2 rounded-lg font-medium transition-all flex items-center gap-2 ${
                          isSpecial ? "bg-yellow-400 hover:bg-yellow-500 !text-gray-950" : "bg-primary-500 hover:bg-primary-600"
                        }`}
                      >
                        <Plus className="w-4 h-4" />
                        Agregar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bandeja de la mesa: cada plato elegido cae como un ícono */}
      <div className="fixed inset-x-0 bottom-0 z-20 px-3 pb-3">
        <button
          type="button"
          data-order-tray
          onClick={() => setShowCart(true)}
          aria-label={units > 0 ? `Pedido de la mesa ${tableId}: ${units} ${units === 1 ? "plato" : "platos"}, ver y enviar` : `Pedido de la mesa ${tableId}: vacío`}
          className="mx-auto flex w-full max-w-3xl items-center gap-3 rounded-3xl border border-white/60 bg-white/70 px-4 py-3 text-left shadow-2xl backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-stone-900/70"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Pedido de la mesa {tableId}</span>
            {tray.length === 0 ? (
              <span className="mt-1 block text-sm text-gray-600 dark:text-gray-300">Toca “Agregar” y tus platos caen aquí 🍽️</span>
            ) : (
              <span className="mt-1 flex flex-wrap items-center gap-1 text-2xl leading-none" aria-hidden>
                {tray.slice(0, MAX_TRAY_ICONS).map((icon) => (
                  <span key={icon.key} className="tray-pop inline-block" title={icon.name}>{icon.emoji}</span>
                ))}
                {tray.length > MAX_TRAY_ICONS && (
                  <span className="ml-1 rounded-full bg-gray-900 px-2 py-0.5 text-xs font-bold text-white dark:bg-white dark:text-gray-900">+{tray.length - MAX_TRAY_ICONS}</span>
                )}
              </span>
            )}
          </span>
          {units > 0 && (
            <span className="shrink-0 rounded-2xl bg-primary-600 px-3.5 py-2.5 text-right text-white">
              <span className="block text-[11px] font-medium opacity-90">Ver y enviar</span>
              <span className="block text-sm font-bold tabular-nums">${total.toLocaleString("es-CO")}</span>
            </span>
          )}
        </button>
      </div>

      {/* Pedido de la mesa */}
      {showCart && (
        <ModalPortal>
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="table-cart-title">
            <div className="absolute inset-0 bg-black/20" onClick={() => setShowCart(false)} />
            <div className="relative flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/60 bg-white/55 shadow-2xl backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-stone-900/55">
              <div className="flex items-center justify-between gap-3 border-b border-black/5 p-5 dark:border-white/10">
                <h2 id="table-cart-title" className="text-xl font-bold text-gray-900 dark:text-white">Pedido de la mesa {tableId}</h2>
                <button onClick={() => setShowCart(false)} aria-label="Cerrar" className="rounded-lg p-1.5 text-gray-500 hover:bg-white/60 dark:hover:bg-white/10">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
                {orderItems.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="mb-3 text-5xl" aria-hidden>🍽️</p>
                    <p className="text-gray-600 dark:text-gray-400">Todavía no has agregado ningún plato</p>
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {orderItems.map((item) => (
                      <li key={item.key} className="flex items-center gap-3 rounded-2xl bg-white/80 p-3 dark:bg-gray-800/80">
                        <span className="text-3xl" aria-hidden>{foodEmoji(item.name, item.category)}</span>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-bold text-gray-900 dark:text-white">{item.name}</h3>
                          {item.id.startsWith("meal:") && item.description && (
                            <p className="text-xs text-gray-600 dark:text-gray-400">{item.description}</p>
                          )}
                          <p className="text-sm text-gray-600 dark:text-gray-400">{item.price}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => updateQuantity(item.key, item.quantity - 1)} aria-label={`Uno menos de ${item.name}`} className="rounded-lg p-1.5 hover:bg-gray-200 dark:hover:bg-gray-600">
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="w-7 text-center font-bold tabular-nums">{item.quantity}</span>
                          <button onClick={() => updateQuantity(item.key, item.quantity + 1)} aria-label={`Uno más de ${item.name}`} className="rounded-lg p-1.5 hover:bg-gray-200 dark:hover:bg-gray-600">
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {orderItems.length > 0 && (
                <div className="space-y-3 border-t border-black/5 p-5 dark:border-white/10">
                  <div className="flex items-center justify-between text-xl font-bold">
                    <span className="text-gray-900 dark:text-white">Total</span>
                    <span className="tabular-nums text-primary-600 dark:text-primary-400">${total.toLocaleString("es-CO")}</span>
                  </div>
                  {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">{error}</p>}
                  {orderSent ? (
                    <div className="rounded-xl bg-green-100 p-4 text-center font-bold text-green-800 dark:bg-green-900/30 dark:text-green-300" role="status">
                      ✓ ¡Pedido enviado a la cocina!
                    </div>
                  ) : (
                    <button
                      onClick={sendOrder}
                      disabled={sending}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-500 py-4 text-lg font-bold text-white transition-all hover:bg-primary-600 disabled:opacity-60"
                    >
                      <Send className="w-5 h-5" />
                      {sending ? "Enviando…" : "Enviar pedido a la cocina"}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
