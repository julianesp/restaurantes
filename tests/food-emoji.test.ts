import { foodEmoji } from "@/lib/food-emoji";

it.each([
  ["Sopa de arrocillo", "", "🍲"],
  ["Bandeja paisa", "Platos fuertes", "🍛"],
  ["Pollo apanado", "", "🍗"],
  ["Limonada de coco", "Bebidas", "🧃"],
  ["Café tinto", "", "☕"],
  ["Hamburguesa doble", "", "🍔"],
  ["Especial de la casa", "Bebidas", "🥤"],
  ["Jugo de fresa", "", "🧃"],
  ["Agua de panela", "", "🥤"],
  ["Chocolate caliente", "", "🍵"],
  ["Carne de res asada", "", "🥩"],
  ["Especial de la casa", "", "🍽️"],
])("%s (%s) → %s", (name, category, emoji) => {
  expect(foodEmoji(name, category)).toBe(emoji);
});
