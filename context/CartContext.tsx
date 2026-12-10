"use client";

import { createContext, useContext, useState, useEffect, ReactNode } from "react";

export interface CartItem {
  id: number | string;
  name: string;
  description: string;
  price: string;
  quantity: number;
  category?: string;
  image?: string;
  /** Plato armado (almuerzo del día): lo que eligió el cliente, una línea por sección. */
  details?: string[];
  /** Enlace para ver ese plato con fotos (/hoy/pedido?…), se manda en el WhatsApp del pedido. */
  url?: string;
}

interface CartContextType {
  cart: CartItem[];
  addToCart: (item: Omit<CartItem, "quantity">) => void;
  removeFromCart: (id: number | string) => void;
  updateQuantity: (id: number | string, quantity: number) => void;
  clearCart: () => void;
  getCartTotal: () => number;
  getCartCount: () => number;
  /** Pone el nombre, precio y foto actuales del menú y quita los platos que ya no están. */
  applyQuote: (items: Array<{ id: string; name: string; unitPrice: number; image?: string | null }>, missing: string[]) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>([]);

  // Cargar carrito desde localStorage
  useEffect(() => {
    const savedCart = localStorage.getItem("restaurante-cart");
    if (savedCart) {
      try {
        setCart(JSON.parse(savedCart));
      } catch (error) {
        console.error("Error loading cart:", error);
      }
    }
  }, []);

  // Guardar carrito en localStorage
  useEffect(() => {
    localStorage.setItem("restaurante-cart", JSON.stringify(cart));
  }, [cart]);

  const addToCart = (item: Omit<CartItem, "quantity">) => {
    setCart((prevCart) => {
      const existingItem = prevCart.find((cartItem) => cartItem.id === item.id);

      if (existingItem) {
        // Si el item ya existe, incrementar cantidad
        return prevCart.map((cartItem) =>
          cartItem.id === item.id
            // Completa la foto si el plato se guardó antes sin ella
            ? { ...cartItem, quantity: cartItem.quantity + 1, image: cartItem.image || item.image }
            : cartItem
        );
      } else {
        // Si es nuevo, agregarlo con cantidad 1
        return [...prevCart, { ...item, quantity: 1 }];
      }
    });
  };

  const removeFromCart = (id: number | string) => {
    setCart((prevCart) => prevCart.filter((item) => item.id !== id));
  };

  const updateQuantity = (id: number | string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(id);
      return;
    }

    setCart((prevCart) =>
      prevCart.map((item) =>
        item.id === id ? { ...item, quantity } : item
      )
    );
  };

  const clearCart = () => {
    setCart([]);
  };

  const getCartTotal = () => {
    return cart.reduce((total, item) => {
      // Extraer el precio numérico (eliminar $ y puntos de miles)
      const price = parseFloat(item.price.replace(/[$.,]/g, ""));
      return total + price * item.quantity;
    }, 0);
  };

  const applyQuote: CartContextType["applyQuote"] = (items, missing) => {
    const byId = new Map(items.map((i) => [i.id, i]));
    setCart((prev) =>
      prev
        .filter((item) => !missing.includes(String(item.id)))
        .map((item) => {
          const q = byId.get(String(item.id));
          return q ? { ...item, name: q.name, price: q.unitPrice.toLocaleString("es-CO"), image: item.image || q.image || undefined } : item;
        })
    );
  };

  const getCartCount = () => {
    return cart.reduce((count, item) => count + item.quantity, 0);
  };

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        getCartTotal,
        getCartCount,
        applyQuote,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
