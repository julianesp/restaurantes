import { all, type Row } from "@/lib/db";
import { loadDailyMeal } from "@/lib/daily-meals-db";
import { decodeSelection, priceSelection, selectionDetails } from "@/lib/daily-meal";
import { parseMealCartId, parsePrice, type ResolvedDish } from "@/lib/order-pricing";

export interface CatalogDish extends ResolvedDish {
  image: string | null;
  /** Descripción del plato en la carta (vacía en almuerzos armados: van en `details`) */
  description: string;
  /** Almuerzo armado: lo elegido, una línea por sección. */
  details: string[];
}

/**
 * Platos guardados del restaurante a los que se refiere un carrito (menú, platos del día y
 * almuerzos armados `meal:<id>:<selección>`). Solo los disponibles; el precio sale de la base de datos.
 */
export async function resolveDishes(restaurantId: string, ids: string[]): Promise<Map<string, CatalogDish>> {
  const found = new Map<string, CatalogDish>();
  const unique = [...new Set(ids)];
  const plain = unique.filter((id) => !parseMealCartId(id));
  if (plain.length) {
    const marks = plain.map(() => "?").join(", ");
    const [menu, specials] = await Promise.all([
      all<Row>(`SELECT id, name, description, price, image FROM menu_items WHERE restaurant_id = ? AND is_available = 1 AND id IN (${marks})`, restaurantId, ...plain),
      all<Row>(`SELECT id, name, description, price, image FROM daily_specials WHERE restaurant_id = ? AND available = 1 AND id IN (${marks})`, restaurantId, ...plain),
    ]);
    for (const d of [...specials, ...menu]) {
      found.set(String(d.id), { name: String(d.name), unitPrice: parsePrice(d.price), image: d.image ? String(d.image) : null, description: String(d.description ?? ""), details: [] });
    }
  }
  for (const id of unique) {
    const ref = parseMealCartId(id);
    if (!ref) continue;
    const meal = await loadDailyMeal(restaurantId, ref.mealId);
    if (!meal?.available) continue;
    const priced = priceSelection(meal, decodeSelection(ref.selection));
    if (!priced.ok) continue;
    const photo = meal.image ?? priced.lines.flatMap((l) => l.options).find((o) => o.image)?.image ?? null;
    found.set(id, { name: meal.name, unitPrice: priced.unitPrice, image: photo, description: "", details: selectionDetails(priced.lines) });
  }
  return found;
}
