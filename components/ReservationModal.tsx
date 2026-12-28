"use client";

import { useState, useEffect } from "react";
import { X, Calendar, Users, Clock, User, Phone, CreditCard, Loader2 } from "lucide-react";
import { createPaymentLink, generatePaymentReference, formatCOP } from "../utils/epayco";
import { RESERVATION_FEE_COP } from "@/lib/order-pricing";
import { createReservationDetailsMessage } from "../utils/whatsapp";
import { useBranding } from "@/context/TenantContext";
import DataNotice from "@/components/DataNotice";
import ModalPortal from "@/components/ModalPortal";
import type { TableState } from "@/components/tables/useTables";

interface ReservationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ReservationModal = ({ isOpen, onClose }: ReservationModalProps) => {
  // Sin cuenta de ePayco conectada no se cobra anticipo: la reserva se envía por WhatsApp
  const { onlinePayments, whatsapp } = useBranding();
  const [formData, setFormData] = useState({
    nombre: "",
    telefono: "",
    fecha: "",
    hora: "",
    personas: "",
    mesa: "",
    comentarios: "",
  });
  // Mesas del restaurante y si están ocupadas ahora (las marca el restaurante desde su panel)
  const [tables, setTables] = useState<TableState[]>([]);
  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/tables", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((t: TableState[]) => setTables(Array.isArray(t) ? t : []))
      .catch(() => setTables([]));
  }, [isOpen]);
  const freeCount = tables.filter((t) => !t.occupied).length;
  /** Comentarios + la mesa elegida, para el mensaje y el aviso al restaurante. */
  const notesWithTable = () =>
    [formData.mesa ? `Mesa preferida: ${formData.mesa}` : "", formData.comentarios.trim()].filter(Boolean).join(" · ");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const RESERVATION_FEE = RESERVATION_FEE_COP;

  useEffect(() => {
    const script = document.createElement("script");
    script.src = "https://checkout.epayco.co/checkout.js";
    script.async = true;
    document.body.appendChild(script);
    return () => {
      document.body.removeChild(script);
    };
  }, []);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    // Limpiar error cuando el usuario empieza a escribir
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.nombre.trim()) {
      newErrors.nombre = "El nombre es requerido";
    }

    if (!formData.telefono.trim()) {
      newErrors.telefono = "El teléfono es requerido";
    } else if (!/^[0-9]{10}$/.test(formData.telefono.replace(/\s/g, ""))) {
      newErrors.telefono = "Ingresa un número válido de 10 dígitos";
    }

    if (!formData.fecha) {
      newErrors.fecha = "La fecha es requerida";
    } else {
      // Crear fecha del input (siempre viene en formato YYYY-MM-DD)
      const [year, month, day] = formData.fecha.split('-').map(Number);
      const selectedDate = new Date(year, month - 1, day);

      // Fecha de hoy a las 00:00:00
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Normalizar la fecha seleccionada también a 00:00:00
      selectedDate.setHours(0, 0, 0, 0);

      if (selectedDate < today) {
        newErrors.fecha = "La fecha no puede ser anterior a hoy";
      }
    }

    if (!formData.hora) {
      newErrors.hora = "La hora es requerida";
    }

    if (!formData.personas) {
      newErrors.personas = "El número de personas es requerido";
    } else if (parseInt(formData.personas) < 1) {
      newErrors.personas = "Debe ser al menos 1 persona";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    if (!onlinePayments) {
      if (!whatsapp) {
        alert("Este restaurante aún no recibe reservas en línea. Comunícate directamente con ellos.");
        return;
      }
      const url = createReservationDetailsMessage(whatsapp, {
        name: formData.nombre,
        phone: formData.telefono,
        date: formData.fecha,
        time: formData.hora,
        people: formData.personas,
        notes: notesWithTable() || undefined,
      });
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }

    setIsProcessingPayment(true);

    try {
      // Generar referencia única
      const reference = generatePaymentReference('RESERVA');

      // Crear descripción del pago
      const description = `Reserva - ${formData.nombre} - ${formData.fecha} ${formData.hora} - ${formData.personas} personas${formData.mesa ? ` - Mesa ${formData.mesa}` : ""}`;

      // URL de redirección después del pago (usa la variable de entorno o el origin actual)
      const baseUrl = process.env.NEXT_PUBLIC_APP_URL || window.location.origin;
      const redirectUrl = `${baseUrl}/payment/success?type=reserva&reference=${reference}`;

      // Crear enlace de pago en Wompi
      const paymentData = await createPaymentLink({
        kind: 'reserva',
        amount: RESERVATION_FEE,
        currency: 'COP',
        reference,
        description,
        customerName: formData.nombre,
        customerPhone: formData.telefono,
        redirectUrl,
      });

      if (!paymentData.success || !paymentData.sessionId) {
        throw new Error('No se recibió la sesión de pago de ePayco');
      }

      // Guardar datos de la reserva en localStorage para después del pago
      localStorage.setItem(`reserva_${reference}`, JSON.stringify({
        ...formData,
        comentarios: notesWithTable(),
        reference,
        createdAt: new Date().toISOString(),
      }));

      // Abrir checkout de ePayco con sessionId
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

    } catch (error: any) {
      console.error('Error al procesar el pago:', error);
      alert('Error al procesar el pago. Por favor intenta de nuevo.');
      setIsProcessingPayment(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex top-[65px] items-center justify-center p-4 bg-black/10 backdrop-blur-sm">
      <div className="relative w-full max-w-lg bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-h-[80vh] overflow-y-auto ">
        {/* Header */}
        <div className="sticky top-0 bg-gradient-to-r from-primary-500 to-secondary-500 text-white p-6 rounded-t-2xl">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 hover:bg-white/20 rounded-full transition-colors"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
          <h2 className="text-2xl font-bold mb-2">Reserva tu Mesa</h2>
          <p className="text-white/90 text-sm">
            Anticipo: $10.000 COP (se descuenta del total)
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Nombre */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              <User className="w-4 h-4 inline mr-2" />
              Nombre completo *
            </label>
            <input
              type="text"
              name="nombre"
              value={formData.nombre}
              onChange={handleChange}
              className={`w-full px-4 py-3 rounded-lg border ${
                errors.nombre
                  ? "border-red-500 focus:ring-red-500"
                  : "border-gray-300 dark:border-gray-600 focus:ring-primary-500"
              } bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2`}
              placeholder="Ej: Juan Pérez"
            />
            {errors.nombre && (
              <p className="text-red-500 text-sm mt-1">{errors.nombre}</p>
            )}
          </div>

          {/* Teléfono */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              <Phone className="w-4 h-4 inline mr-2" />
              Teléfono *
            </label>
            <input
              type="tel"
              name="telefono"
              value={formData.telefono}
              onChange={handleChange}
              className={`w-full px-4 py-3 rounded-lg border ${
                errors.telefono
                  ? "border-red-500 focus:ring-red-500"
                  : "border-gray-300 dark:border-gray-600 focus:ring-primary-500"
              } bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2`}
              placeholder="Ej: 3001234567"
            />
            {errors.telefono && (
              <p className="text-red-500 text-sm mt-1">{errors.telefono}</p>
            )}
          </div>

          {/* Fecha y Hora */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                <Calendar className="w-4 h-4 inline mr-2" />
                Fecha *
              </label>
              <input
                type="date"
                name="fecha"
                value={formData.fecha}
                onChange={handleChange}
                min={new Date().toISOString().split("T")[0]}
                className={`w-full px-4 py-3 rounded-lg border ${
                  errors.fecha
                    ? "border-red-500 focus:ring-red-500"
                    : "border-gray-300 dark:border-gray-600 focus:ring-primary-500"
                } bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2`}
              />
              {errors.fecha && (
                <p className="text-red-500 text-sm mt-1">{errors.fecha}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                <Clock className="w-4 h-4 inline mr-2" />
                Hora *
              </label>
              <input
                type="time"
                name="hora"
                value={formData.hora}
                onChange={handleChange}
                className={`w-full px-4 py-3 rounded-lg border ${
                  errors.hora
                    ? "border-red-500 focus:ring-red-500"
                    : "border-gray-300 dark:border-gray-600 focus:ring-primary-500"
                } bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2`}
              />
              {errors.hora && (
                <p className="text-red-500 text-sm mt-1">{errors.hora}</p>
              )}
            </div>
          </div>

          {/* Número de personas */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              <Users className="w-4 h-4 inline mr-2" />
              Número de personas *
            </label>
            <select
              name="personas"
              value={formData.personas}
              onChange={handleChange}
              className={`w-full px-4 py-3 rounded-lg border ${
                errors.personas
                  ? "border-red-500 focus:ring-red-500"
                  : "border-gray-300 dark:border-gray-600 focus:ring-primary-500"
              } bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2`}
            >
              <option value="">Selecciona...</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                <option key={num} value={num}>
                  {num} {num === 1 ? "persona" : "personas"}
                </option>
              ))}
              <option value="11">Más de 10 personas</option>
            </select>
            {errors.personas && (
              <p className="text-red-500 text-sm mt-1">{errors.personas}</p>
            )}
          </div>

          {/* Mesa: el cliente ve cuáles están ocupadas ahora mismo */}
          {tables.length > 0 && (
            <div>
              <label htmlFor="reserva-mesa" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Mesa (opcional)
              </label>
              <p className="mb-2 flex items-center gap-3 text-xs text-gray-600 dark:text-gray-400">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-green-500" />{freeCount} {freeCount === 1 ? "libre" : "libres"} ahora</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-500" />{tables.length - freeCount} {tables.length - freeCount === 1 ? "ocupada" : "ocupadas"}</span>
              </p>
              <div id="reserva-mesa" role="radiogroup" aria-label="Mesa" className="flex flex-wrap gap-2">
                {tables.map(({ table_number: n, occupied, capacity }) => {
                  const chosen = formData.mesa === String(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={chosen}
                      disabled={occupied}
                      onClick={() => setFormData((prev) => ({ ...prev, mesa: chosen ? "" : String(n) }))}
                      title={occupied ? `Mesa ${n}: ocupada ahora` : `Mesa ${n}: ${capacity} puestos`}
                      className={`min-w-[3.25rem] rounded-xl border-2 px-2.5 py-1.5 text-sm font-bold leading-tight transition-colors ${
                        occupied
                          ? "cursor-not-allowed border-red-200 bg-red-50 text-red-400 line-through dark:border-red-900 dark:bg-red-950/30 dark:text-red-400/70"
                          : chosen
                            ? "border-primary-500 bg-primary-500 text-white"
                            : "border-green-300 bg-green-50 text-green-800 hover:border-green-500 dark:border-green-800 dark:bg-green-950/30 dark:text-green-300"
                      }`}
                    >
                      {n}
                      <span className="block text-[10px] font-medium opacity-80 no-underline">{occupied ? "ocupada" : `${capacity} puestos`}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                Es la ocupación de este momento; el restaurante te confirma la mesa para tu hora.
              </p>
            </div>
          )}

          {/* Comentarios */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Comentarios adicionales (opcional)
            </label>
            <textarea
              name="comentarios"
              value={formData.comentarios}
              onChange={handleChange}
              rows={3}
              className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Ej: Preferencia de ubicación, alergias, etc."
            />
          </div>

          {/* Info importante */}
          <div className="bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-lg p-4">
            <div className="flex items-start space-x-3">
              <CreditCard className="w-5 h-5 text-primary-600 dark:text-primary-400 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-gray-700 dark:text-gray-300">
                <p className="font-semibold text-primary-700 dark:text-primary-400 mb-1">
                  Información importante:
                </p>
                {onlinePayments ? (
                  <ul className="space-y-1 list-disc list-inside">
                    <li>Anticipo de {formatCOP(RESERVATION_FEE)} requerido</li>
                    <li>Mesa reservada por 1 hora</li>
                    <li>El anticipo se descuenta del total de tu cuenta</li>
                  </ul>
                ) : (
                  <ul className="space-y-1 list-disc list-inside">
                    <li>Tu solicitud se envía al WhatsApp del restaurante</li>
                    <li>El restaurante te confirma la disponibilidad</li>
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Buttons */}
          <div className="flex space-x-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-6 py-3 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isProcessingPayment}
              className="flex-1 px-6 py-3 bg-gradient-to-r from-primary-500 to-secondary-500 text-white rounded-lg hover:shadow-lg transition-all duration-300 font-semibold disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {isProcessingPayment ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Procesando...
                </>
              ) : (
                <>
                  {onlinePayments ? `Pagar ${formatCOP(RESERVATION_FEE)}` : "Reservar por WhatsApp"}
                </>
              )}
            </button>
          </div>
            <DataNotice className="mt-3" />
        </form>
      </div>
    </div>
    </ModalPortal>
  );
};

export default ReservationModal;
