"use client";

import { X, Plus, Minus, Trash2, ShoppingBag, ArrowRight, UtensilsCrossed } from "lucide-react";
import { useCart } from "../context/CartContext";
import Link from "next/link";
import ModalPortal from "@/components/ModalPortal";
import { DELIVERY_FEE_COP, parsePrice } from "@/lib/order-pricing";

interface ShoppingCartProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ShoppingCart({ isOpen, onClose }: ShoppingCartProps) {
  const { cart, updateQuantity, removeFromCart, clearCart, getCartTotal, getCartCount } = useCart();
  const count = getCartCount();

  const formatPrice = (price: number) => `$${price.toLocaleString("es-CO")}`;

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-gray-800 rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92vh] sm:max-h-[90vh] shadow-2xl flex flex-col"
      >
        {/* Encabezado */}
        <div className="flex items-center justify-between gap-3 px-4 py-4 sm:p-6 border-b border-gray-200 dark:border-gray-700">
          <div className="flex min-w-0 items-center gap-2.5">
            <ShoppingBag className="w-6 h-6 shrink-0 text-primary-500" aria-hidden />
            <h2 id="cart-title" className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white whitespace-nowrap">
              Tu pedido
            </h2>
            {count > 0 && (
              <span className="shrink-0 whitespace-nowrap rounded-full bg-primary-100 px-2.5 py-0.5 text-sm font-semibold text-primary-800 dark:bg-primary-900/50 dark:text-primary-200">
                {count} {count === 1 ? "plato" : "platos"}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="shrink-0 p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-all"
          >
            <X className="w-6 h-6 text-gray-600 dark:text-gray-300" />
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:p-6">
          {cart.length === 0 ? (
            <div className="text-center py-12">
              <ShoppingBag className="w-16 h-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
                Tu pedido está vacío
              </h3>
              <p className="text-gray-600 dark:text-gray-300 mb-6">
                Agrega algunos platos para continuar
              </p>
              <Link
                href="/menu"
                onClick={onClose}
                className="inline-block bg-primary-500 hover:bg-primary-600 text-white px-6 py-3 rounded-lg font-bold transition-all"
              >
                Ver Menú
              </Link>
            </div>
          ) : (
            <ul className="space-y-3">
              {cart.map((item) => {
                const unit = parsePrice(item.price);
                return (
                  <li key={item.id} className="flex gap-3 rounded-xl bg-gray-50 p-3 dark:bg-gray-700 sm:gap-4 sm:p-4">
                    {/* Foto */}
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-primary-100 to-secondary-100 dark:from-primary-900/30 dark:to-secondary-900/30 sm:h-24 sm:w-24 flex items-center justify-center">
                      {item.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.image} alt={item.name} className="h-full w-full object-cover" />
                      ) : (
                        <UtensilsCrossed className="h-7 w-7 text-primary-600 dark:text-primary-300" aria-hidden />
                      )}
                    </div>

                    {/* Datos, cantidad y precio */}
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-semibold leading-snug text-gray-900 dark:text-white line-clamp-2">{item.name}</h4>
                        <button
                          onClick={() => removeFromCart(item.id)}
                          aria-label={`Quitar ${item.name}`}
                          className="-mr-1 -mt-1 shrink-0 rounded-lg p-1.5 hover:bg-red-100 dark:hover:bg-red-900/30 transition-all"
                        >
                          <Trash2 className="h-5 w-5 text-red-500" />
                        </button>
                      </div>
                      {item.details?.length ? (
                        <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-300 line-clamp-2">{item.details.join(" · ")}</p>
                      ) : item.description ? (
                        <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300 line-clamp-1">{item.description}</p>
                      ) : null}

                      <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                        <div className="flex items-center rounded-full border border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-800">
                          <button
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            aria-label="Uno menos"
                            className="p-1.5 sm:p-2 text-gray-700 dark:text-gray-200"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="min-w-7 text-center font-semibold tabular-nums text-gray-900 dark:text-white" aria-live="polite">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            aria-label="Uno más"
                            className="p-1.5 sm:p-2 text-gray-700 dark:text-gray-200"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                        <p className="text-right leading-tight">
                          <span className="block font-bold tabular-nums text-primary-600 dark:text-primary-400">
                            {formatPrice(unit * item.quantity)}
                          </span>
                          {item.quantity > 1 && (
                            <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{formatPrice(unit)} c/u</span>
                          )}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}

              <li>
                <button
                  onClick={clearCart}
                  className="w-full py-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg font-medium transition-all"
                >
                  Vaciar pedido
                </button>
              </li>
            </ul>
          )}
        </div>

        {/* Total y continuar */}
        {cart.length > 0 && (
          <div className="border-t border-gray-200 dark:border-gray-700 px-4 py-4 sm:p-6 space-y-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between">
              <span className="text-lg font-bold text-gray-900 dark:text-white">Subtotal</span>
              <span className="text-2xl font-bold tabular-nums text-primary-600 dark:text-primary-400">
                {formatPrice(getCartTotal())}
              </span>
            </div>

            <Link
              href="/checkout"
              onClick={onClose}
              className="btn-press flex items-center justify-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-6 py-3.5 rounded-xl font-bold transition-all w-full"
            >
              Continuar con el pedido
              <ArrowRight className="w-5 h-5" />
            </Link>

            <p className="text-xs text-center text-gray-500 dark:text-gray-400">
              En el siguiente paso eliges cómo pagar. El envío a domicilio ({formatPrice(DELIVERY_FEE_COP)}) se suma allí.
            </p>
          </div>
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
