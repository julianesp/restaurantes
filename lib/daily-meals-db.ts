import { all, first } from "@/lib/db";
import { mealFromRow, type DailyMeal } from "@/lib/daily-meal";

/** Almuerzos armados disponibles de un restaurante (/hoy, portada, panel). */
export async function loadDailyMeals(restaurantId: string): Promise<DailyMeal[]> {
  const rows = await all(
    "SELECT * FROM daily_meals WHERE restaurant_id = ? AND available = 1 ORDER BY created_at ASC",
    restaurantId
  );
  return rows.map(mealFromRow);
}

/** Un almuerzo del restaurante (aunque esté oculto: el enlace de un pedido viejo debe seguir abriendo). */
export async function loadDailyMeal(restaurantId: string, id: string): Promise<DailyMeal | null> {
  const row = await first("SELECT * FROM daily_meals WHERE id = ? AND restaurant_id = ?", id, restaurantId);
  return row ? mealFromRow(row) : null;
}

export interface SimpleSpecial {
  id: string;
  name: string;
  description: string | null;
  price: string | null;
  image: string | null;
}

/** Platos del día sueltos (daily_specials) disponibles. */
export const loadSpecials = (restaurantId: string) =>
  all<SimpleSpecial>(
    `SELECT id, name, description, price, image FROM daily_specials
     WHERE restaurant_id = ? AND available = 1 ORDER BY created_at DESC`,
    restaurantId
  );
