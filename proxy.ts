import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import {
  parseHost,
  TENANT_SLUG_HEADER,
  TENANT_HOST_HEADER,
} from "@/lib/tenant-host";

// Rutas completamente públicas (sin Clerk) - cron jobs
const isCronRoute = createRouteMatcher([
  '/api/cron/(.*)',
]);

const isPublicRoute = createRouteMatcher([
  "/",
  "/plataforma(.*)", // Landing de la plataforma SaaS (dominio raíz)
  "/api/platform/slug-available", // Verificación de subdominio libre
  "/api/platform/visit", // Contador anónimo de visitas a la landing (límite por IP)
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/menu(.*)",
  "/nosotros(.*)",
  "/blog(.*)",
  "/galeria(.*)",
  "/checkout(.*)",
  "/payment/(.*)",
  "/invoice(.*)",
  "/mesa/(.*)", // Páginas de pedidos por QR para mesas
  "/api/tenant", // Datos públicos del restaurante actual
  "/api/featured-dishes(.*)", // Platos destacados (lectura pública; las escrituras exigen admin en la ruta)
  "/media/(.*)", // Imágenes públicas de los restaurantes (R2)
  "/api/epayco/(.*)",
  "/api/notify-order", // Aviso de pedido pagado: solo con pago confirmado por ePayco (lib/customer-payment.ts)
  "/api/notify-reservation", // Aviso de reserva pagada: igual
  "/api/menu/(.*)",
  "/api/orders/(.*)",
  "/api/weekly-dishes(.*)",
  "/api/suggestions(.*)", // Buzón de sugerencias
  "/api/daily-specials(.*)", // Platos del día (lectura pública para el modal)
  "/api/daily-meals(.*)", // Almuerzos armados del día (lectura pública; escrituras con adminCtx)
  "/hoy(.*)", // Menú del día: el cliente arma su plato y ve el pedido con fotos
  "/pedido(.*)", // Pedido con fotos que el restaurante abre desde el WhatsApp del pedido
  "/api/permanent-dishes(.*)", // Platos permanentes (lectura pública para el modal)
  "/mesero(.*)", // Panel del mesero (protegido por PIN propio)
  "/api/waiters/verify", // Verificación de PIN de mesero (o del código que le llegó al correo)
  "/api/waiters/email-code", // Pedir el código de ingreso por correo (Resend), con límite de envíos
  "/api/tables", // Mesas libres/ocupadas: lectura pública (reservas); cambios con adminCtx/staffCtx en la ruta (el mesero con PIN no tiene sesión de Clerk)
  "/api/kitchen-chat", // Chat de cocina: lo autoriza staffCtx() (sesión de mesero o miembro del panel)
  "/register", // Redirige a /registro (error de escritura frecuente)
  "/tiquetera/(.*)", // Tiquetera del cliente por su enlace personal (token aleatorio; sin cuenta, nunca el panel)
  "/api/google/drive/callback", // Vuelta de Google al conectar Drive: solo acepta un state firmado por Brasaya (lib/google-drive.ts)
  "/terminos", // Términos y condiciones de Brasaya
  "/privacidad", // Política de tratamiento de datos personales
]);

// /cocina (vista del chef) exige sesión igual que /admin; su pertenencia se verifica en el layout de cada una
const isAdminRoute = createRouteMatcher(["/admin(.*)", "/cocina(.*)"]);
// Crear un restaurante: quien llega sin sesión casi siempre es nuevo, así que va a crear cuenta
const isSignUpRoute = createRouteMatcher(["/registro(.*)"]);
// Páginas que exigen sesión (fuera de /admin y /cocina): sin sesión se redirige a entrar en vez de un 404
const isProtectedPage = createRouteMatcher(["/registro(.*)", "/panel(.*)", "/mi-tiquetera(.*)"]);
const isApiAdminRoute = createRouteMatcher([
  "/api/menu/categories(.*)",
  "/api/menu/items(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  // Bypass Clerk completamente para rutas de cron
  if (isCronRoute(req)) {
    return NextResponse.next();
  }

  // --- Resolución del restaurante (tenant) por host --------------------------
  // Se descartan SIEMPRE las cabeceras x-tenant-* que envíe el cliente para que
  // nadie pueda suplantar a otro restaurante; solo valen las calculadas aquí.
  const requestHeaders = new Headers(req.headers);
  requestHeaders.delete(TENANT_SLUG_HEADER);
  requestHeaders.delete(TENANT_HOST_HEADER);

  const host = parseHost(req.headers.get("host"));
  if (host.kind === "tenant") requestHeaders.set(TENANT_SLUG_HEADER, host.slug);
  if (host.kind === "custom") requestHeaders.set(TENANT_HOST_HEADER, host.host);

  const forward = () => NextResponse.next({ request: { headers: requestHeaders } });

  // Dominio raíz de la plataforma (y hosts sin restaurante: localhost, *.workers.dev): la portada es
  // la landing de Brasaya, no la de un restaurante. Cada restaurante vive en <slug>.<dominio>.
  if ((host.kind === "platform" || host.kind === "fallback") && req.nextUrl.pathname === "/") {
    const url = req.nextUrl.clone();
    url.pathname = "/plataforma";
    return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
  }

  // Permitir rutas públicas sin ninguna protección
  if (isPublicRoute(req)) {
    return forward();
  }

  const { userId } = await auth();

  // Proteger rutas de admin
  if (isAdminRoute(req)) {
    if (!userId) {
      // Redirigir a sign-in si no está autenticado
      const signInUrl = new URL("/sign-in", req.url);
      signInUrl.searchParams.set("redirect_url", req.url);
      return NextResponse.redirect(signInUrl);
    }
    // Usuario autenticado; la pertenencia al restaurante se verifica en app/admin/layout.tsx
    return forward();
  }

  // Proteger API routes de escritura del menú (POST, PUT, DELETE)
  // Las lecturas (GET) son públicas
  if (isApiAdminRoute(req) && req.method !== "GET") {
    if (!userId) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    // Usuario autenticado, la verificación de admin se hace en cada ruta
    return forward();
  }

  // Páginas protegidas sin sesión (/registro, /panel…): a iniciar sesión (o a crear cuenta, en
  // /registro) y de vuelta a la página. auth.protect() aquí responde un 404 en vez de redirigir.
  if (!userId && isProtectedPage(req)) {
    const target = new URL(isSignUpRoute(req) ? "/sign-up" : "/sign-in", req.url);
    target.searchParams.set("redirect_url", req.url);
    return NextResponse.redirect(target);
  }

  // Para todas las demás rutas, requerir autenticación (una ruta inexistente responde la 404 del sitio)
  await auth.protect();
  return forward();
});

export const config = {
  matcher: [
    // Todo salvo internos de Next y archivos estáticos (cualquier ruta con extensión).
    // Patrón simple: vinext rechaza el matcher largo recomendado por Clerk.
    "/((?!_next|.*\\..*).*)",
    // Siempre ejecutar para rutas de API
    "/(api|trpc)(.*)",
  ],
};
