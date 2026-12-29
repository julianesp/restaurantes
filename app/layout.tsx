import type { Metadata } from "next";
import { Geist, Geist_Mono, Outfit } from "next/font/google";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { ThemeProvider } from "next-themes";
import { ClerkProvider } from "@clerk/nextjs";
import { esES } from "@clerk/localizations";
import AOSInit from "@/components/AOSInit";
import { CartProvider } from "@/context/CartContext";
import CartButton from "@/components/CartButton";
import { FloatingThemeToggle } from "@/components/ThemeToggle";
import UnauthorizedNotice from "@/components/UnauthorizedNotice";
import ThemeScheduler from "@/components/ThemeScheduler";
import { headers } from "next/headers";
import { colombiaPeriod, parseThemeMode, themeStorageKeyFor, THEME_MODE_COOKIE } from "@/lib/theme-schedule";
import { ThemeModeProvider } from "@/components/ThemeMode";
import { getTenant, isPlatformHost } from "@/lib/tenant";
import { brandingFor, themeCss } from "@/lib/branding";
import { TenantProvider } from "@/context/TenantContext";
import LogoIntro from "@/components/LogoIntro";
import { LOGO_INTRO_COOKIE } from "@/lib/logo-intro";
import { platformShareMetadata } from "@/lib/platform-share";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Títulos: sans geométrica, cálida y legible (cuerpo en Geist)
const outfit = Outfit({
  variable: "--font-display",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Íconos de la plataforma Brasaya (pestaña, iOS, Android). Ver public/brand/.
const icons: Metadata["icons"] = {
  icon: [
    { url: "/brand/favicon.svg", type: "image/svg+xml" },
    { url: "/favicon.ico", sizes: "48x48" },
  ],
  apple: "/brand/apple-touch-icon.png",
};

export async function generateMetadata(): Promise<Metadata> {
  // En el dominio raíz getTenant() cae en el restaurante por defecto: ahí van los metadatos de Brasaya
  const tenant = (await isPlatformHost()) ? null : await getTenant();

  // Dominio raíz: metadatos de la plataforma (la landing define su propio título)
  if (!tenant) {
    return {
      title: "Brasaya: tu restaurante en línea",
      description: "Menú digital, pedidos por QR y gestión para restaurantes.",
      icons,
      manifest: "/manifest.json",
      // Nombre corto al agregar el sitio a la pantalla de inicio (si no, el celular usa el título completo)
      applicationName: "Brasaya",
      appleWebApp: { title: "Brasaya" },
      ...platformShareMetadata,
    };
  }

  const tagline = typeof tenant.settings?.tagline === "string" ? tenant.settings.tagline : "";
  const city = typeof tenant.settings?.city === "string" ? tenant.settings.city : "";
  const description =
    tagline || `Menú, pedidos y reservas en línea de ${tenant.name}${city ? ` en ${city}` : ""}.`;
  return {
    title: tenant.name,
    description,
    openGraph: { title: tenant.name, description, type: "website", locale: "es_CO" },
    icons,
    manifest: "/manifest.json",
    applicationName: tenant.name,
    appleWebApp: { title: tenant.name },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const tenant = await getTenant();
  const platformHost = await isPlatformHost();
  // En el dominio raíz (sin restaurante) se usa una marca neutra de la plataforma
  const branding = tenant
    ? brandingFor(tenant)
    : { ...brandingFor({ id: "", slug: "", name: "Brasaya", status: "active", plan: "platform", trial_ends_at: null, paid_until: null, owner_email: "", custom_domain: null, settings: {}, monthly_price_cop: null }) };
  const theme = themeCss(branding.primaryColor);
  // Tema por la hora de Colombia: claro 7:00-18:00, oscuro el resto (ver lib/theme-schedule.ts)
  const period = colombiaPeriod();
  // Se lee del encabezado Cookie (cookies() de next/headers rompe el render en vinext)
  const cookieHeader = (await headers()).get("cookie") ?? "";
  const mode = parseThemeMode(
    cookieHeader.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${THEME_MODE_COOKIE}=`))?.slice(THEME_MODE_COOKIE.length + 1)
  );

  return (
    <ClerkProvider localization={esES}>
      <html lang="es" suppressHydrationWarning>
        <body
          className={`${geistSans.variable} ${geistMono.variable} ${outfit.variable} antialiased bg-[rgb(var(--background))] text-gray-900 dark:text-gray-100`}
        >
          {/* Tema del restaurante. Va en el body (no en un <head> propio): vinext inyecta scripts en el
              <head> y declararlo aquí provoca un error de hidratación. */}
          {theme && <style dangerouslySetInnerHTML={{ __html: theme }} />}
          {/* Entrada con el logo: solo en la primera página de la sesión (cookie) */}
          {!cookieHeader.split(";").some((c) => c.trim().startsWith(`${LOGO_INTRO_COOKIE}=`)) && (
            platformHost || !tenant
              ? <LogoIntro logoUrl="/brand/brasaya-mark.svg" name="Brasaya" />
              : <LogoIntro logoUrl={branding.logoUrl} name={branding.name} />
          )}
          <ThemeProvider
            attribute="class"
            defaultTheme={mode === "auto" ? period.theme : mode}
            enableSystem={false}
            enableColorScheme={false}
            disableTransitionOnChange
            storageKey={themeStorageKeyFor(mode, period)}
            forcedTheme={undefined}
          >
            <ThemeModeProvider initialMode={mode}>
            <TenantProvider branding={branding}>
              <CartProvider>
                {children}
                <CartButton />
                <FloatingThemeToggle />
                <UnauthorizedNotice />
                <ThemeScheduler periodId={period.id} />
                <AOSInit />
                <Analytics />
              </CartProvider>
            </TenantProvider>
            </ThemeModeProvider>
          </ThemeProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
