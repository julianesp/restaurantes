"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Navbar from "../../components/Navbar/page";
import Footer from "../../containers/Footer/page";
import { useCart } from "../../context/CartContext";
import { createPaymentLink, generatePaymentReference } from "../../utils/epayco";
import { DELIVERY_FEE_COP, orderLinkPath } from "@/lib/order-pricing";
import DataNotice from "@/components/DataNotice";
import { createOrderMessage } from "../../utils/whatsapp";
import { useBranding } from "@/context/TenantContext";
import PaymentChoice from "@/components/PaymentChoice";
import { paymentNote, paymentOptions, type PaymentOptionId } from "@/lib/payment-options";
import { formatChange, openPendingTab, quoteCart, saveDeliveryOrder, sendTabTo } from "@/lib/order-client";
import Swal from "sweetalert2";
import {
  User,
  Mail,
  Phone,
  MapPin,
  Home,
  AlertCircle,
  CheckCircle,
} from "lucide-react";

export default function CheckoutPage() {
  const router = useRouter();
  const { cart, getCartTotal, clearCart, applyQuote } = useCart();
  // Pago en línea (ePayco del restaurante), transferencia a Nequi o pago al recibir: los dos
  // últimos envían el pedido por WhatsApp
  const branding = useBranding();
  const { whatsapp, nequi } = branding;
  const options = paymentOptions(branding);
  const [selectedPayment, setSelectedPayment] = useState<PaymentOptionId>(options[0].id);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  // Pedido por WhatsApp ya registrado: número y enlace para volver a abrir el chat
  const [sent, setSent] = useState<{ orderNumber: string; url: string; total: number } | null>(null);
  const [priceNotice, setPriceNotice] = useState<string[]>([]);

  // El carrito vive en el navegador y puede tener precios viejos: al abrir el checkout se ponen los
  // del menú de hoy y se avisa lo que cambió
  const cartKey = cart.map((i) => `${i.id}:${i.price}`).join("|");
  useEffect(() => {
    if (!cart.length) return;
    let cancelled = false;
    quoteCart(cart)
      .then((q) => {
        if (cancelled || q.changes.length === 0) return;
        applyQuote(q.items, q.missing);
        setPriceNotice(q.changes.map((c) => formatChange(c, formatPrice)));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey]);

  useEffect(() => {
    const script = document.createElement("script");
    script.src = "https://checkout.epayco.co/checkout.js";
    script.async = true;
    document.body.appendChild(script);
    return () => {
      document.body.removeChild(script);
    };
  }, []);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    notes: "",
  });

  const formatPrice = (price: number) => {
    return `$${price.toLocaleString("es-CO")}`;
  };

  const deliveryCost = DELIVERY_FEE_COP;
  const subtotal = getCartTotal();
  const total = subtotal + deliveryCost;

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (selectedPayment !== "online") {
      if (!formData.name.trim() || !formData.phone.trim() || !formData.address.trim()) {
        alert("Escribe tu nombre, teléfono y dirección para enviar el pedido.");
        return;
      }
      if (!whatsapp) {
        alert("Este restaurante aún no recibe pedidos en línea. Comunícate directamente con ellos.");
        return;
      }
      // WhatsApp se abre en una pestaña preparada en este clic (si no, el navegador la bloquea)
      const tab = openPendingTab();
      setIsProcessing(true);
      try {
        // 1) Precios de hoy: si algo cambió, se actualiza el carrito y el cliente revisa antes de enviar
        const quote = await quoteCart(cart);
        if (quote.changes.length) {
          tab?.close();
          applyQuote(quote.items, quote.missing);
          setPriceNotice(quote.changes.map((c) => formatChange(c, formatPrice)));
          await Swal.fire({
            icon: "info",
            title: "Actualizamos tu pedido",
            html: `Algunos precios cambiaron:<br><br>${quote.changes.map((c) => formatChange(c, formatPrice)).join("<br>")}<br><br>Revisa el total y vuelve a enviar.`,
            confirmButtonColor: "rgb(var(--primary-600))",
          });
          return;
        }
        // 2) Se registra en el panel del restaurante (platos y precios del servidor)
        const address = [formData.address, formData.city].filter((v) => v.trim()).join(", ");
        const saved = await saveDeliveryOrder({
          items: cart,
          service: "domicilio",
          delivery: true,
          name: formData.name.trim(),
          phone: formData.phone.trim(),
          address,
          notes: formData.notes.trim(),
          payment: paymentNote(selectedPayment, nequi),
        });
        if (!saved.ok) {
          tab?.close();
          await Swal.fire({ icon: "error", title: "No se pudo enviar", text: saved.error, confirmButtonColor: "rgb(var(--primary-600))" });
          return;
        }
        // 3) Mensaje con lo guardado (mismos precios que verá el restaurante)
        const { order } = saved;
        const url = createOrderMessage(whatsapp, {
          orderNumber: order.orderNumber,
          name: formData.name.trim(),
          phone: formData.phone.trim(),
          service: "Domicilio",
          address,
          notes: formData.notes.trim() || undefined,
          payment: paymentNote(selectedPayment, nequi),
          items: [
            ...order.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.unitPrice, details: i.details })),
            ...(order.deliveryFee ? [{ name: "Envío", quantity: 1, price: order.deliveryFee }] : []),
          ],
          total: order.total,
          orderUrl: `${window.location.origin}${orderLinkPath(cart, { service: "domicilio", delivery: true })}`,
        });
        sendTabTo(tab, url);
        setSent({ orderNumber: order.orderNumber, url, total: order.total });
        clearCart();
      } catch {
        tab?.close();
        await Swal.fire({ icon: "error", title: "Sin conexión", text: "Revisa tu internet e intenta de nuevo.", confirmButtonColor: "rgb(var(--primary-600))" });
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    setIsProcessing(true);

    try {
      // Generar referencia única para el pedido
      const reference = generatePaymentReference('PEDIDO');

      // Crear descripción del pedido
      const itemsDescription = cart.map(item => `${item.quantity}x ${item.name}`).join(', ');
      const description = `Pedido Restaurante - ${itemsDescription}`;

      // URL de retorno después del pago
      const redirectUrl = `${window.location.origin}/payment/success?reference=${reference}`;

      // Crear enlace de pago en Wompi
      const paymentData = await createPaymentLink({
        kind: 'pedido',
        items: cart.map((item) => ({ id: item.id, quantity: item.quantity })),
        delivery: true,
        amount: total,
        currency: 'COP',
        reference: reference,
        description: description,
        customerEmail: formData.email,
        customerName: formData.name,
        customerPhone: formData.phone,
        redirectUrl: redirectUrl,
      });

      // Guardar información del pedido en localStorage para recuperarla después del pago
      localStorage.setItem('pending-order', JSON.stringify({
        reference,
        cart,
        formData,
        total,
        timestamp: Date.now(),
      }));
      // La página de regreso (/payment/success) lee "pedido_<referencia>" para avisar al restaurante
      localStorage.setItem(`pedido_${reference}`, JSON.stringify({
        nombre: formData.name,
        telefono: formData.phone,
        direccion: formData.address,
        barrio: formData.city,
        notas: formData.notes,
        tipoServicio: 'domicilio',
        items: [...cart.map((item) => ({ name: item.name, quantity: item.quantity })), { name: 'Envío', quantity: 1 }],
        total,
        reference,
        createdAt: new Date().toISOString(),
      }));

      // Abrir checkout de ePayco con el sessionId
      if (paymentData.sessionId) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const handler = (window as any).ePayco?.checkout?.configure({
          sessionId: paymentData.sessionId,
          type: "standard",
          test: process.env.NEXT_PUBLIC_EPAYCO_TEST_MODE === "true",
        });
        if (handler) {
          handler.open();
        } else {
          throw new Error('No se pudo inicializar el checkout de ePayco');
        }
      } else {
        throw new Error('No se recibió la sesión de pago');
      }
    } catch (error: any) {
      console.error('Error al procesar el pago:', error);
      alert(`Error al procesar el pago: ${error.message || 'Error desconocido'}. Por favor, intenta nuevamente.`);
      setIsProcessing(false);
    }
  };

  if (sent) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-900 dark:to-primary-950">
        <Navbar />
        <div className="pt-32 px-4 pb-16">
          <div className="max-w-md mx-auto bg-white dark:bg-gray-800 rounded-2xl p-8 text-center shadow-2xl">
            <div className="w-16 h-16 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-5">
              <CheckCircle className="w-10 h-10 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Pedido {sent.orderNumber}</h1>
            <p className="text-gray-600 dark:text-gray-300 mb-2">
              {branding.name} ya lo tiene registrado. Termina de enviarlo en WhatsApp para que te lo confirmen.
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">Total: <strong>{formatPrice(sent.total)}</strong></p>
            <a
              href={sent.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press inline-flex w-full justify-center rounded-xl bg-[#25D366] px-6 py-3 font-semibold text-white hover:bg-[#1ebe5b]"
            >
              Abrir WhatsApp otra vez
            </a>
            <button onClick={() => router.push("/menu")} className="mt-3 text-sm font-semibold text-primary-600 hover:underline">
              Volver al menú
            </button>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  if (cart.length === 0 && !showSuccess) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-900 dark:to-primary-950">
        <Navbar />
        <div className="pt-32 px-4 pb-16">
          <div className="max-w-2xl mx-auto text-center">
            <AlertCircle className="w-16 h-16 text-gray-400 mx-auto mb-4" />
            <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">
              Tu carrito está vacío
            </h2>
            <p className="text-gray-600 dark:text-gray-300 mb-6">
              Agrega algunos platos antes de proceder al pago
            </p>
            <button
              onClick={() => router.push("/menu")}
              className="bg-primary-500 hover:bg-primary-600 text-white px-8 py-3 rounded-lg font-bold transition-all"
            >
              Ver Menú
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (showSuccess) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-900 dark:to-primary-950 flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-2xl p-8 text-center shadow-2xl">
          <div className="w-20 h-20 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle className="w-12 h-12 text-white" />
          </div>
          <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">
            ¡Pedido Confirmado!
          </h2>
          <p className="text-gray-600 dark:text-gray-300 mb-6">
            Tu pedido ha sido procesado exitosamente. Recibirás un mensaje de
            confirmación por WhatsApp.
          </p>
          <div className="bg-primary-50 dark:bg-primary-900/20 rounded-xl p-4 mb-6">
            <p className="text-sm text-gray-700 dark:text-gray-300">
              Total pagado: <span className="font-bold text-primary-500">{formatPrice(total)}</span>
            </p>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Redirigiendo en unos segundos...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-900 dark:to-primary-950">
      <Navbar />

      <div className="pt-24 pb-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-8">
            Finalizar Pedido
          </h1>

          <div className="grid lg:grid-cols-3 gap-8">
            {/* Formulario */}
            <div className="lg:col-span-2 space-y-6">
              {/* Información de Contacto */}
              <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-lg">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
                  Información de Contacto
                </h2>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      <User className="w-4 h-4" />
                      Nombre Completo
                    </label>
                    <input
                      type="text"
                      name="name"
                      required
                      value={formData.name}
                      onChange={handleInputChange}
                      className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      placeholder="Juan Pérez"
                    />
                  </div>

                  <div className="grid md:grid-cols-2 gap-4">
                    <div>
                      <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        <Mail className="w-4 h-4" />
                        Email
                      </label>
                      <input
                        type="email"
                        name="email"
                        required
                        value={formData.email}
                        onChange={handleInputChange}
                        className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                        placeholder="juan@email.com"
                      />
                    </div>

                    <div>
                      <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        <Phone className="w-4 h-4" />
                        Teléfono
                      </label>
                      <input
                        type="tel"
                        name="phone"
                        required
                        value={formData.phone}
                        onChange={handleInputChange}
                        className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                        placeholder="+57 300 000 0000"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      <MapPin className="w-4 h-4" />
                      Dirección de Entrega
                    </label>
                    <input
                      type="text"
                      name="address"
                      required
                      value={formData.address}
                      onChange={handleInputChange}
                      className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      placeholder="Calle 123 #45-67"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      <Home className="w-4 h-4" />
                      Ciudad
                    </label>
                    <input
                      type="text"
                      name="city"
                      required
                      value={formData.city}
                      onChange={handleInputChange}
                      className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      placeholder="Ciudad, departamento"
                    />
                  </div>

                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2 block">
                      Notas Adicionales (Opcional)
                    </label>
                    <textarea
                      name="notes"
                      value={formData.notes}
                      onChange={handleInputChange}
                      rows={3}
                      className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      placeholder="Indicaciones especiales para la entrega..."
                    ></textarea>
                  </div>
                </form>
              </div>

              {/* Forma de pago (lib/payment-options.ts) */}
              <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-lg">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
                  Forma de pago
                </h2>
                <PaymentChoice options={options} value={selectedPayment} onChange={setSelectedPayment} total={total} />
              </div>
            </div>

            {/* Resumen del Pedido */}
            <div className="lg:col-span-1">
              <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-lg sticky top-24">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
                  Resumen del Pedido
                </h2>

                {priceNotice.length > 0 && (
                  <div role="status" className="mb-5 rounded-xl border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-900 dark:border-yellow-900/50 dark:bg-yellow-950/40 dark:text-yellow-100">
                    <p className="font-semibold">Actualizamos los precios de tu pedido:</p>
                    <ul className="mt-1 space-y-0.5">
                      {priceNotice.map((line) => <li key={line}>{line}</li>)}
                    </ul>
                  </div>
                )}

                <div className="space-y-4 mb-6">
                  {cart.map((item) => (
                    <div
                      key={item.id}
                      className="flex justify-between items-start"
                    >
                      <div className="flex-1">
                        <p className="font-medium text-gray-900 dark:text-white">
                          {item.name}
                        </p>
                        {item.details && item.details.length > 0 && (
                          <ul className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">
                            {item.details.map((d) => <li key={d}>{d}</li>)}
                          </ul>
                        )}
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                          Cantidad: {item.quantity}
                        </p>
                      </div>
                      <p className="font-bold text-gray-900 dark:text-white">
                        {item.price}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="border-t border-gray-200 dark:border-gray-700 pt-4 space-y-3">
                  <div className="flex justify-between text-gray-600 dark:text-gray-400">
                    <span>Subtotal:</span>
                    <span>{formatPrice(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-gray-600 dark:text-gray-400">
                    <span>Envío:</span>
                    <span>{formatPrice(deliveryCost)}</span>
                  </div>
                  <div className="flex justify-between text-xl font-bold text-gray-900 dark:text-white border-t border-gray-200 dark:border-gray-700 pt-3">
                    <span>Total:</span>
                    <span className="text-primary-500">{formatPrice(total)}</span>
                  </div>
                </div>

                <button
                  onClick={handleSubmit}
                  disabled={isProcessing}
                  className="w-full mt-6 bg-primary-500 hover:bg-primary-600 disabled:bg-gray-400 text-white px-6 py-4 rounded-lg font-bold text-lg transition-all shadow-lg disabled:cursor-not-allowed"
                >
                  {isProcessing ? "Procesando..." : selectedPayment === "online" ? "Pagar en línea" : "Enviar pedido por WhatsApp"}
                </button>

                <DataNotice className="mt-4" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
}
