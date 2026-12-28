"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { UtensilsCrossed, KeyRound, Loader2, MessageSquare, LayoutGrid, Mail, ArrowLeft } from "lucide-react";
import { PIN_MIN_LENGTH, PIN_MAX_LENGTH } from "@/lib/waiter-pin";
import { WAITER_SESSION_KEY as SESSION_KEY, WaiterSessionContext, type WaiterSession } from "@/components/mesero/WaiterSession";
import WaiterAlerts from "@/components/mesero/WaiterAlerts";

/** Acceso por PIN del mesero y pestañas de su panel. */
export default function MeseroGate({ children, account }: { children: React.ReactNode; account?: { name: string } }) {
  const { signOut } = useClerk();
  // Con cuenta (correo verificado) no hay PIN: la sesión de Clerk basta y las peticiones no llevan token
  const [authed, setAuthed] = useState(!!account);
  const [checking, setChecking] = useState(!account);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [session, setSession] = useState<WaiterSession | null>(account ? { name: account.name, token: "" } : null);
  const pathname = usePathname();
  // Ingreso con código al correo (Resend): "pin" | "email" (pedir el código) | "code" (escribirlo)
  const [mode, setMode] = useState<"pin" | "email" | "code">("pin");
  const [emailCodeAvailable, setEmailCodeAvailable] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (account) return;
    fetch("/api/waiters/email-code").then((r) => (r.ok ? r.json() : null)).then((d) => setEmailCodeAvailable(!!d?.available)).catch(() => {});
  }, [account]);

  const startSession = (data: { waiter: { name: string }; token: string }) => {
    const next: WaiterSession = { name: data.waiter.name, token: data.token };
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(next)); } catch {}
    setSession(next);
    setPin("");
    setCode("");
    setAuthed(true);
  };

  const requestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/waiters/email-code", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || "No se pudo enviar el código"); return; }
      setNotice(data.message || "Revisa tu correo.");
      setMode("code");
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/waiters/verify", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || "Código incorrecto"); return; }
      startSession(data);
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (account) return;
    try {
      const parsed = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
      // Las sesiones anteriores al token del servidor no sirven: se pide el PIN de nuevo
      if (parsed?.name && parsed?.token) { setSession(parsed); setAuthed(true); }
    } catch {}
    setChecking(false);
  }, []);

  const logout = () => {
    if (account) {
      signOut({ redirectUrl: "/" }).catch(() => {});
      return;
    }
    const token = session?.token;
    if (token) fetch("/api/waiters/verify", { method: "DELETE", headers: { "X-Waiter-Token": token } }).catch(() => {});
    try { sessionStorage.removeItem(SESSION_KEY); } catch {}
    setSession(null);
    setAuthed(false);
    setPin("");
  };

  const handlePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/waiters/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "PIN incorrecto"); return; }
      startSession(data);
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  const addDigit = (d: string) => { if (pin.length < PIN_MAX_LENGTH) setPin(p => p + d); };
  const deleteDigit = () => setPin(p => p.slice(0, -1));

  if (checking) return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
      <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
    </div>
  );

  if (!authed) return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-orange-50 dark:from-gray-900 dark:to-gray-800 flex items-center justify-center px-4">
      <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-2xl p-8 w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="w-16 h-16 bg-gradient-to-br from-primary-500 to-orange-500 rounded-full flex items-center justify-center mx-auto mb-4 shadow-lg">
            <UtensilsCrossed className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Panel del Mesero</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
            {mode === "pin" ? "Ingresa tu PIN para continuar" : mode === "email" ? "Te enviamos un código a tu correo" : "Escribe el código que te llegó"}
          </p>
        </div>

        {mode !== "pin" ? (
          <div>
            {mode === "email" ? (
              <form onSubmit={requestCode} className="space-y-3">
                <label htmlFor="waiter-email" className="block text-sm font-medium text-gray-700 dark:text-gray-300">Tu correo (el que registró el restaurante)</label>
                <input id="waiter-email" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
                  placeholder="tucorreo@gmail.com" />
                {error && <p className="text-red-500 text-sm text-center">{error}</p>}
                <button type="submit" disabled={!email || loading}
                  className="w-full flex items-center justify-center gap-2 bg-primary-500 hover:bg-primary-600 disabled:opacity-50 text-white py-3 rounded-xl font-bold transition-all">
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Mail className="w-5 h-5" />}
                  {loading ? "Enviando..." : "Enviarme el código"}
                </button>
              </form>
            ) : (
              <form onSubmit={verifyCode} className="space-y-3">
                <p className="text-sm text-gray-600 dark:text-gray-300 text-center">{notice}</p>
                <label htmlFor="waiter-code" className="sr-only">Código de 6 dígitos</label>
                <input id="waiter-code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-center font-mono text-2xl tracking-[0.5em] text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
                  placeholder="000000" />
                {error && <p className="text-red-500 text-sm text-center">{error}</p>}
                <button type="submit" disabled={code.length !== 6 || loading}
                  className="w-full flex items-center justify-center gap-2 bg-primary-500 hover:bg-primary-600 disabled:opacity-50 text-white py-3 rounded-xl font-bold transition-all">
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <KeyRound className="w-5 h-5" />}
                  {loading ? "Verificando..." : "Entrar"}
                </button>
                <button type="button" onClick={() => { setMode("email"); setCode(""); setError(""); }} className="w-full text-sm text-primary-600 hover:underline">
                  No me llegó: pedir otro código
                </button>
              </form>
            )}
            <button type="button" onClick={() => { setMode("pin"); setError(""); }} className="mt-5 flex w-full items-center justify-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400">
              <ArrowLeft className="h-4 w-4" /> Entrar con PIN
            </button>
          </div>
        ) : (
        <>
        <form onSubmit={handlePin}>
          {/* Indicador de dígitos: los PIN nuevos tienen 6-8 (lib/waiter-pin.ts); crece al escribir */}
          <div className="flex justify-center gap-3 mb-6">
            {Array.from({ length: Math.max(PIN_MIN_LENGTH, pin.length) }).map((_, i) => (
              <div key={i} className={`w-4 h-4 rounded-full border-2 transition-all ${
                pin.length > i
                  ? "bg-primary-500 border-primary-500"
                  : "bg-transparent border-gray-300 dark:border-gray-600"
              }`} />
            ))}
          </div>

          {/* Teclado numérico */}
          <div className="grid grid-cols-3 gap-3 mb-4">
            {[1,2,3,4,5,6,7,8,9].map(n => (
              <button key={n} type="button" onClick={() => addDigit(n.toString())}
                className="h-14 rounded-xl bg-gray-100 dark:bg-gray-700 hover:bg-primary-50 dark:hover:bg-primary-900/20 hover:text-primary-600 text-gray-900 dark:text-white font-bold text-xl transition-all active:scale-95">
                {n}
              </button>
            ))}
            <div />
            <button type="button" onClick={() => addDigit("0")}
              className="h-14 rounded-xl bg-gray-100 dark:bg-gray-700 hover:bg-primary-50 dark:hover:bg-primary-900/20 hover:text-primary-600 text-gray-900 dark:text-white font-bold text-xl transition-all active:scale-95">
              0
            </button>
            <button type="button" onClick={deleteDigit}
              className="h-14 rounded-xl bg-gray-100 dark:bg-gray-700 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-500 text-gray-500 dark:text-gray-400 font-bold text-lg transition-all active:scale-95">
              ←
            </button>
          </div>

          {error && <p className="text-red-500 text-sm text-center mb-3">{error}</p>}

          <button type="submit" disabled={pin.length < 4 || loading}
            className="w-full flex items-center justify-center gap-2 bg-primary-500 hover:bg-primary-600 disabled:opacity-50 text-white py-3 rounded-xl font-bold text-lg transition-all">
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <KeyRound className="w-5 h-5" />}
            {loading ? "Verificando..." : "Ingresar"}
          </button>
        </form>

        {/* Sin PIN: el dueño registró su correo en el equipo */}
        <p className="mt-5 text-center text-sm text-gray-500 dark:text-gray-400">
          ¿Tu dueño registró tu correo?{" "}
          {emailCodeAvailable ? (
            <button type="button" onClick={() => { setMode("email"); setError(""); }} className="font-semibold text-primary-600 hover:underline">
              Recibir un código en mi correo
            </button>
          ) : (
            <a href="/sign-in?redirect_url=/mesero" className="font-semibold text-primary-600 hover:underline">
              Entrar con mi correo
            </a>
          )}
        </p>
        </>
        )}
      </div>
    </div>
  );

  if (!session) return null;

  const tab = (href: string, label: string, Icon: typeof LayoutGrid) => {
    const active = href === "/mesero" ? pathname === "/mesero" || pathname.startsWith("/mesero/mesa") : pathname.startsWith(href);
    return (
      <Link href={href} aria-current={active ? "page" : undefined}
        className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${active ? "bg-white text-primary-700" : "text-white/90 hover:bg-white/15"}`}>
        <Icon className="w-3.5 h-3.5" />
        {label}
      </Link>
    );
  };

  return (
    <WaiterSessionContext.Provider value={{ session, logout }}>
      {/* pr-16: deja libre el botón flotante de tema (FloatingThemeToggle) en la esquina */}
      <div className="bg-primary-500 text-white pl-4 pr-16 py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-semibold">Mesero: {session.name}</span>
        <nav className="flex items-center gap-1">
          {tab("/mesero", "Mesas", LayoutGrid)}
          {tab("/mesero/chat", "Chat de cocina", MessageSquare)}
        </nav>
        <button onClick={logout} className="text-white/80 hover:text-white underline text-xs">
          Cerrar sesión
        </button>
      </div>
      <WaiterAlerts token={session.token} onExpired={logout} />
      {children}
    </WaiterSessionContext.Provider>
  );
}

