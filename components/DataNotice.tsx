"use client";

import Link from "next/link";
import { useBranding } from "@/context/TenantContext";

/** Aviso de datos personales bajo los formularios de pedido y reserva (Ley 1581). */
export default function DataNotice({ className = "" }: { className?: string }) {
  const { name } = useBranding();
  return (
    <p className={`text-xs text-center text-gray-500 dark:text-gray-400 ${className}`}>
      Al enviar, {name || "el restaurante"} usa sus datos (nombre, teléfono y dirección) solo para atender su pedido o reserva,
      a través de la plataforma Brasaya.{" "}
      <Link href="/privacidad" target="_blank" className="underline hover:text-primary-600">Política de tratamiento de datos</Link>
    </p>
  );
}
