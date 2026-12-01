import { redirect } from "next/navigation";

// Error de escritura frecuente: la página para crear un restaurante es /registro
export default function RegisterRedirect() {
  redirect("/registro");
}
