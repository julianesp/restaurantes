// Ícono divertido (emoji) para un plato según su nombre o categoría: se usa en la "bandeja" del pedido
// de la mesa (QR), donde cada plato que elige el comensal cae como un ícono. Puro, sin dependencias.

const RULES: Array<[RegExp, string]> = [
  [/almuerzo|corrientazo|ejecutivo|men[uú] del d[ií]a|bandeja/i, "🍛"],
  [/sopa|sancocho|ajiaco|caldo|crema de|mondongo|cazuela/i, "🍲"],
  [/pollo|alitas|nuggets/i, "🍗"],
  [/carne|\bres\b|lomo|chuleta|cerdo|costilla|chicharr[oó]n|asado|churrasco|filete|picada/i, "🥩"],
  [/pescado|mojarra|trucha|bagre|tilapia|salm[oó]n|at[uú]n/i, "🐟"],
  [/camar[oó]n|marisco|ceviche|langostino/i, "🦐"],
  [/hamburguesa|burger/i, "🍔"],
  [/perro|hot ?dog|salchicha/i, "🌭"],
  [/pizza/i, "🍕"],
  [/arepa|empanada|pastel|tamal/i, "🫓"],
  [/taco|burrito|quesadilla|nacho/i, "🌮"],
  [/pasta|espagueti|spaghetti|lasa[gñ]a|fettuccine/i, "🍝"],
  [/arroz|paella/i, "🍚"],
  [/ensalada|vegetal|vegano|verdura/i, "🥗"],
  [/\bpapas?\b|francesa|fritas|yuca/i, "🍟"],
  [/huevo|desayuno|calentado|omelet/i, "🍳"],
  [/\bpan\b|sandwich|s[aá]ndwich|s[aá]nduche|tostada|croissant/i, "🥪"],
  [/helado/i, "🍨"],
  [/postre|torta|pastel de|brownie|flan|tres leches|dulce|cheesecake|galleta/i, "🍰"],
  [/caf[eé]|tinto|capuchino|latte|espresso/i, "☕"],
  [/\bt[eé]\b|arom[aá]tica|chocolate caliente/i, "🍵"],
  [/cerveza|chela|pola/i, "🍺"],
  [/vino|sangr[ií]a/i, "🍷"],
  [/c[oó]ctel|coctel|mojito|margarita|michelada/i, "🍹"],
  [/jugo|limonada|batido|malteada|smoothie|naranja|lulo|mora|maracuy[aá]/i, "🧃"],
  [/gaseosa|soda|coca|refresco|agua|bebida/i, "🥤"],
  [/fruta|salpic[oó]n|banano|fresa/i, "🍓"],
];

/** Emoji del plato: primero por el nombre, luego por la categoría; si no hay pista, un plato servido. */
export function foodEmoji(name: string, category = ""): string {
  for (const text of [name, category]) {
    for (const [re, emoji] of RULES) if (re.test(text)) return emoji;
  }
  return "🍽️";
}
