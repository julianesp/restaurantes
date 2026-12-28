import KitchenDishes from "@/components/kitchen/KitchenDishes";

export default function CocinaPlatosPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-1">Platos de hoy</h1>
      <p className="text-gray-600 dark:text-gray-400 mb-6">
        Qué conviene tener listo y qué se acabó. Un plato agotado deja de verse en la carta, en el QR de las mesas y en los domicilios.
      </p>
      <KitchenDishes />
    </div>
  );
}
