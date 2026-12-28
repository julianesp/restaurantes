"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Edit,
  Trash2,
  Save,
  X,
  Loader2,
  Coffee,
  Soup,
  Salad,
  UtensilsCrossed,
  Pizza,
  IceCream,
  Cake,
} from "lucide-react";
import Swal from "sweetalert2";
import ImageUploader from "@/components/admin/ImageUploader";
import ModalPortal from "@/components/ModalPortal";

interface MenuItem {
  id: string;
  category_id: string;
  name: string;
  description: string;
  price: string;
  image?: string | null;
  is_vegetarian: boolean;
  is_spicy: boolean;
  is_available: boolean;
  display_order: number;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  display_order: number;
  is_active: boolean;
}

const iconMap: Record<string, any> = {
  Coffee,
  Soup,
  Salad,
  UtensilsCrossed,
  Pizza,
  IceCream,
  Cake,
};

/** true desde el ancho "lg" (1024 px): allí el formulario va en la columna lateral; abajo, en un modal. */
function useIsDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return desktop;
}

export default function AdminMenuPage() {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const isDesktop = useIsDesktop();
  const formOpen = isCreating || !!editingItem;
  const modalOpen = formOpen && !isDesktop;

  // Con el modal abierto: la página de atrás no se desplaza y Escape lo cierra
  useEffect(() => {
    if (!modalOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFormData({ name: "", description: "", price: "", image: "" });
        setEditingItem(null);
        setIsCreating(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [modalOpen]);

  // Form state
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    price: "",
    image: "",
  });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);

      // Cargar categorías
      const catResponse = await fetch("/api/menu/categories");
      if (catResponse.ok) {
        const catData = await catResponse.json();
        setCategories(catData);
        if (catData.length > 0 && !selectedCategory) {
          setSelectedCategory(catData[0].id);
        }
      }

      // Cargar items
      const itemsResponse = await fetch("/api/menu/items");
      if (itemsResponse.ok) {
        const itemsData = await itemsResponse.json();
        setItems(itemsData);
      }
    } catch (error) {
      console.error("Error al cargar datos:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateItem = async () => {
    // Normalizar y validar campos
    const nameTrim = formData.name?.trim() || "";
    const priceRaw = formData.price || "";
    // Eliminar símbolos y separadores, dejar sólo números y punto
    const priceNormalized = priceRaw.toString().replace(/[^0-9.-]/g, "");
    const categoryId =
      selectedCategory || (categories[0] && categories[0].id) || "";

    if (!nameTrim) {
      Swal.fire({
        icon: "warning",
        title: "Campo requerido",
        text: "Por favor ingresa el nombre del item",
        confirmButtonColor: "#3b82f6",
      });
      return;
    }

    if (!priceNormalized || Number.isNaN(Number(priceNormalized))) {
      Swal.fire({
        icon: "warning",
        title: "Precio inválido",
        text: "Por favor ingresa un precio válido (ej. 13000)",
        confirmButtonColor: "#3b82f6",
      });
      return;
    }

    if (!categoryId) {
      Swal.fire({
        icon: "warning",
        title: "Categoría requerida",
        text: "Por favor crea o selecciona una categoría antes de crear el item",
        confirmButtonColor: "#3b82f6",
      });
      return;
    }

    try {
      const response = await fetch("/api/menu/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: categoryId,
          ...formData,
          name: nameTrim,
          price: priceNormalized,
        }),
      });

      if (response.ok) {
        await loadData();
        resetForm();
        setIsCreating(false);
        Swal.fire({
          icon: "success",
          title: "¡Creado!",
          text: "Item del menú creado correctamente",
          timer: 2000,
          showConfirmButton: false,
        });
      } else {
        Swal.fire({
          icon: "error",
          title: "Error",
          text: "Error al crear el item",
          confirmButtonColor: "#3b82f6",
        });
      }
    } catch (error) {
      console.error("Error:", error);
      Swal.fire({
        icon: "error",
        title: "Error",
        text: "Error al crear el item",
        confirmButtonColor: "#3b82f6",
      });
    }
  };

  const handleUpdateItem = async () => {
    if (!editingItem) return;

    // Normalizar precio y categoría al actualizar
    const nameTrim = formData.name?.trim() || "";
    const priceRaw = formData.price || "";
    const priceNormalized = priceRaw.toString().replace(/[^0-9.-]/g, "");
    const categoryId =
      selectedCategory || (categories[0] && categories[0].id) || "";

    if (!nameTrim) {
      Swal.fire({
        icon: "warning",
        title: "Campo requerido",
        text: "Por favor ingresa el nombre del item",
        confirmButtonColor: "#3b82f6",
      });
      return;
    }

    if (!priceNormalized || Number.isNaN(Number(priceNormalized))) {
      Swal.fire({
        icon: "warning",
        title: "Precio inválido",
        text: "Por favor ingresa un precio válido (ej. 13000)",
        confirmButtonColor: "#3b82f6",
      });
      return;
    }

    if (!categoryId) {
      Swal.fire({
        icon: "warning",
        title: "Categoría requerida",
        text: "Por favor selecciona una categoría",
        confirmButtonColor: "#3b82f6",
      });
      return;
    }

    try {
      const response = await fetch(`/api/menu/items/${editingItem.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: categoryId,
          ...formData,
          name: nameTrim,
          price: priceNormalized,
          is_available: editingItem.is_available,
        }),
      });

      if (response.ok) {
        await loadData();
        resetForm();
        setEditingItem(null);
        Swal.fire({
          icon: "success",
          title: "¡Actualizado!",
          text: "Item del menú actualizado correctamente",
          timer: 2000,
          showConfirmButton: false,
        });
      } else {
        Swal.fire({
          icon: "error",
          title: "Error",
          text: "Error al actualizar el item",
          confirmButtonColor: "#3b82f6",
        });
      }
    } catch (error) {
      console.error("Error:", error);
      Swal.fire({
        icon: "error",
        title: "Error",
        text: "Error al actualizar el item",
        confirmButtonColor: "#3b82f6",
      });
    }
  };

  const handleDeleteItem = async (id: string) => {
    const result = await Swal.fire({
      icon: "warning",
      title: "¿Estás seguro?",
      text: "Esta acción eliminará el item del menú permanentemente",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
    });

    if (!result.isConfirmed) return;

    try {
      const response = await fetch(`/api/menu/items/${id}`, {
        method: "DELETE",
      });

      if (response.ok) {
        await loadData();
        Swal.fire({
          icon: "success",
          title: "¡Eliminado!",
          text: "Item del menú eliminado correctamente",
          timer: 2000,
          showConfirmButton: false,
        });
      } else {
        Swal.fire({
          icon: "error",
          title: "Error",
          text: "Error al eliminar el item",
          confirmButtonColor: "#3b82f6",
        });
      }
    } catch (error) {
      console.error("Error:", error);
      Swal.fire({
        icon: "error",
        title: "Error",
        text: "Error al eliminar el item",
        confirmButtonColor: "#3b82f6",
      });
    }
  };

  const handleEditItem = (item: MenuItem) => {
    setEditingItem(item);
    const formattedPrice = item.price.startsWith("$") ? item.price : formatPrice(item.price);
    setFormData({
      name: item.name,
      description: item.description,
      price: formattedPrice,
      image: (item as any).image || "",
    });
    setIsCreating(false);
  };

  // Función para formatear el precio con $ y separadores de miles
  const formatPrice = (value: string): string => {
    // Eliminar todo excepto números
    const numbers = value.replace(/\D/g, "");

    if (!numbers) return "";

    // Agregar separadores de miles
    const formatted = numbers.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

    // Agregar símbolo de peso
    return `$${formatted}`;
  };

  // Manejador para el cambio de precio
  const handlePriceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatPrice(e.target.value);
    setFormData({ ...formData, price: formatted });
  };

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      price: "",
      image: "",
    });
    setEditingItem(null);
    setIsCreating(false);
  };

  const filteredItems = items.filter(
    (item) => item.category_id === selectedCategory,
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
      </div>
    );
  }

  const formBody = (
    <>
    <div className="flex justify-between items-center mb-6">
      <h3 id="menu-item-form-title" className="text-lg font-bold text-gray-900 dark:text-white">
        {editingItem ? "Editar Item" : "Nuevo Item"}
      </h3>
      <button
        onClick={resetForm}
        className="text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
      >
        <X className="w-5 h-5" />
      </button>
    </div>

    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          Nombre *
        </label>
        <input
          type="text"
          value={formData.name}
          onChange={(e) =>
            setFormData({ ...formData, name: e.target.value })
          }
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
          placeholder="Ej: Bandeja Paisa"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          Descripción
        </label>
        <textarea
          value={formData.description}
          onChange={(e) =>
            setFormData({
              ...formData,
              description: e.target.value,
            })
          }
          rows={3}
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
          placeholder="Descripción del plato"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          Precio *
        </label>
        <input
          type="text"
          value={formData.price}
          onChange={handlePriceChange}
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
          placeholder="Ej: $12.000"
        />
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          Escribe solo números, el formato se aplicará automáticamente
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          Foto del plato
        </label>
        <ImageUploader
          value={formData.image}
          onChange={(url) => setFormData({ ...formData, image: url })}
        />
      </div>

      <button
        onClick={editingItem ? handleUpdateItem : handleCreateItem}
        className="w-full flex items-center justify-center gap-2 bg-primary-500 text-white px-4 py-3 rounded-lg hover:bg-primary-600 transition-colors font-semibold"
      >
        <Save className="w-5 h-5" />
        {editingItem ? "Actualizar" : "Crear"}
      </button>
    </div>
    </>
  );

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Título de la página (la navegación y el usuario están en AdminNavbar) */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Gestión de Menú</h1>
          <button
            onClick={() => {
              resetForm();
              setIsCreating(true);
            }}
            className="flex items-center gap-2 bg-primary-500 text-white px-4 py-2 rounded-lg hover:bg-primary-600 transition-colors"
          >
            <Plus className="w-5 h-5" />
            Nuevo Item
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className={`grid gap-8 ${formOpen && isDesktop ? "lg:grid-cols-4" : ""}`}>
          {/* Lista de items */}
          <div className={formOpen && isDesktop ? "lg:col-span-3" : ""}>
            {/* Categorías */}
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-4 mb-6">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
                Categorías
              </h3>
              <div className="flex flex-wrap gap-2">
                {categories.map((category) => {
                  const Icon = iconMap[category.icon] || UtensilsCrossed;
                  return (
                    <button
                      key={category.id}
                      onClick={() => setSelectedCategory(category.id)}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
                        selectedCategory === category.id
                          ? "bg-primary-500 text-white"
                          : "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600"
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      {category.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Items del menú */}
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
              {filteredItems.length === 0 ? (
                <div className="col-span-full bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 text-center">
                  <p className="text-gray-500 dark:text-gray-400">
                    No hay items en esta categoría
                  </p>
                </div>
              ) : (
                filteredItems.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white dark:bg-gray-800 rounded-lg shadow-lg overflow-hidden"
                  >
                    {item.image && (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="w-full h-32 object-cover"
                      />
                    )}
                    <div className="p-6">
                    <div className="flex justify-between items-start">
                      <div className="flex-1">
                        <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
                          {item.name}
                        </h3>
                        <p className="text-gray-600 dark:text-gray-300 mb-3">
                          {item.description}
                        </p>
                        <div className="flex items-center gap-3">
                          <span className="text-2xl font-bold text-primary-500">
                            {item.price}
                          </span>
                          {item.is_vegetarian && (
                            <span className="bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200 text-xs px-2 py-1 rounded-full">
                              🌱 Veggie
                            </span>
                          )}
                          {item.is_spicy && (
                            <span className="bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200 text-xs px-2 py-1 rounded-full">
                              🌶️ Picante
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleEditItem(item)}
                          className="p-2 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors"
                        >
                          <Edit className="w-5 h-5" />
                        </button>
                        <button
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Formulario: columna lateral en computador; en celular y tablet, modal (ver abajo) */}
          {formOpen && isDesktop && (
            <div className="lg:col-span-1">
              <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 sticky top-20">
                {formBody}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Celular y tablet: el formulario en un modal de vidrio (translúcido con desenfoque, como el menú de la landing) */}
      {modalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="menu-item-form-title">
            <div className="absolute inset-0 bg-black/20" onClick={resetForm} />
            <div className="relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/60 bg-white/55 shadow-2xl backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-stone-900/55 sm:max-w-md sm:rounded-3xl">
              <span className="mx-auto mt-3 h-1 w-10 shrink-0 rounded-full bg-stone-300 dark:bg-stone-600 sm:hidden" aria-hidden />
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                {formBody}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
