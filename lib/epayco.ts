/**
 * ePayco: creación de sesiones de Checkout y validación de transacciones.
 *
 * Seguridad: lo que llega al webhook (o en la URL de respuesta) NO se cree tal cual. Antes de dar
 * por pagado algo se consulta la transacción en la API de validación de ePayco por su ref_payco y
 * se usan solo esos datos.
 */

export interface CheckoutSessionInput {
  /** Nombre que ve el cliente en el checkout */
  name: string;
  amount: number;
  description: string;
  /** Referencia propia (invoice) */
  invoice: string;
  /** URL a la que vuelve el navegador tras pagar */
  responseUrl: string;
  /** URL del webhook de confirmación */
  confirmationUrl: string;
  extras: { extra1?: string; extra2?: string; extra3?: string };
  billing?: { email?: string; name?: string; phone?: string };
  /** Cuenta que cobra. Sin ella se usa la de Brasaya (solo para la mensualidad de la plataforma). */
  credentials?: EpaycoCredentials;
}

/** Llaves de API (Apify) de una cuenta de ePayco. */
export interface EpaycoCredentials {
  publicKey: string;
  privateKey: string;
}

/** Cuenta de ePayco de Brasaya: cobra SOLO la mensualidad de la plataforma. */
export function platformCredentials(): EpaycoCredentials {
  const publicKey = process.env.NEXT_PUBLIC_EPAYCO_PUBLIC_KEY;
  const privateKey = process.env.EPAYCO_PRIVATE_KEY;
  if (!publicKey || !privateKey) throw new Error("Faltan las llaves de ePayco de la plataforma");
  return { publicKey, privateKey };
}

/** Llaves de Brasaya, o null si no están configuradas (no lanza: sirve para consultas opcionales). */
export function platformCredentialsOrNull(): EpaycoCredentials | null {
  try {
    return platformCredentials();
  } catch {
    return null;
  }
}

/** Inicia sesión en la API de ePayco con unas llaves. Devuelve el token o null si no son válidas. */
export async function epaycoLogin({ publicKey, privateKey }: EpaycoCredentials): Promise<string | null> {
  const basicAuth = btoa(`${publicKey}:${privateKey}`);
  try {
    const res = await fetch("https://apify.epayco.co/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Basic ${basicAuth}` },
      body: JSON.stringify({ public_key: publicKey }),
    });
    const auth = (await res.json().catch(() => ({}))) as { token?: string };
    return auth.token || null;
  } catch (error) {
    console.error("[epayco] Error iniciando sesión:", error);
    return null;
  }
}

const isTest = () => process.env.NEXT_PUBLIC_EPAYCO_TEST_MODE === "true";

/** Crea una sesión de ePayco Checkout v2 y devuelve su sessionId. */
export async function createCheckoutSession(input: CheckoutSessionInput): Promise<{ sessionId: string; token?: string }> {
  // 1) Autenticación (Apify) con la cuenta que cobra
  const token = await epaycoLogin(input.credentials ?? platformCredentials());
  if (!token) throw new Error("No se pudo autenticar con ePayco");

  // 2) Sesión de pago. ePayco exige taxBase + tax == amount: se envía sin IVA desglosado.
  const amount = Math.round(input.amount);
  const session = {
    checkout_version: "2",
    name: input.name,
    currency: "COP",
    amount,
    description: input.description,
    lang: "ES",
    invoice: input.invoice,
    country: "CO",
    taxBase: amount,
    tax: 0,
    taxIco: 0,
    test: isTest(),
    response: input.responseUrl,
    confirmation: input.confirmationUrl,
    methodsDisable: ["SP", "CASH"],
    method: "POST",
    billing: {
      email: input.billing?.email || "cliente@brasaya.com",
      name: input.billing?.name || "Cliente",
      address: "Colombia",
      typeDoc: "CC",
      numberDoc: "0",
      callingCode: "+57",
      mobilePhone: input.billing?.phone || "3000000000",
    },
    extras: input.extras,
  };

  const res = await fetch("https://apify.epayco.co/payment/session/create", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(session),
  });
  const result = (await res.json()) as {
    success?: boolean;
    data?: { sessionId?: string; token?: string };
    textResponse?: string;
    message?: string;
  };
  if (!result.success || !result.data?.sessionId) {
    console.error("ePayco session error:", JSON.stringify(result));
    throw new Error(result.textResponse || result.message || "ePayco no creó la sesión de pago");
  }
  return { sessionId: result.data.sessionId, token: result.data.token };
}

/** Datos de una transacción según la API de validación de ePayco. */
export interface EpaycoTransaction {
  refPayco: string;
  /** 1 = Aceptada, 2 = Rechazada, 3 = Pendiente, 4 = Fallida (y otros códigos de ePayco) */
  codResponse: number;
  state: string;
  amount: number;
  currency: string;
  invoice: string;
  extra1: string;
  extra2: string;
  extra3: string;
  method: string;
  isTest: boolean;
}

/**
 * Consulta una transacción en ePayco por su ref_payco. Devuelve null si no existe o la API falla.
 * Es la única fuente que se usa para marcar pagos como aprobados.
 *
 * Primero la API pública de validación; si no responde (desde nov. 2026 contesta "Error de datos o
 * conexión" a toda referencia, también las de posib y neurai), la API autenticada de la cuenta que
 * cobró (`credentials`: la de Brasaya para la mensualidad, la del restaurante para sus pedidos).
 */
export async function validateTransaction(
  refPayco: string,
  credentials?: EpaycoCredentials | null,
): Promise<EpaycoTransaction | null> {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(refPayco)) return null;
  const tx = await validatePublic(refPayco);
  if (tx || !credentials) return tx;
  return transactionDetail(refPayco, credentials);
}

/** Estados de la API autenticada → códigos x_cod_response de la API de validación. */
const STATUS_CODES: Record<string, number> = {
  aceptada: 1,
  aprobada: 1,
  rechazada: 2,
  pendiente: 3,
  fallida: 4,
  // El cliente cerró el checkout o lo dejó vencer: no hubo pago (igual que una fallida)
  cancelada: 4,
  abandonada: 4,
  expirada: 4,
};

/** Consulta autenticada (Apify) de una transacción de la cuenta dueña de las llaves. */
async function transactionDetail(refPayco: string, credentials: EpaycoCredentials): Promise<EpaycoTransaction | null> {
  // referencePayco es numérico en ePayco
  if (!/^\d{1,20}$/.test(refPayco)) return null;
  const token = await epaycoLogin(credentials);
  if (!token) return null;
  try {
    const res = await fetch("https://apify.epayco.co/transaction/detail", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ filter: { referencePayco: Number(refPayco) } }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { success?: boolean; data?: Record<string, unknown> };
    const d = body.data;
    if (!body.success || !d || d.referencePayco === undefined || d.referencePayco === null) return null;
    const s = (v: unknown) => (v === undefined || v === null ? "" : String(v));
    const extras = (d.extras && typeof d.extras === "object" ? d.extras : {}) as Record<string, unknown>;
    const status = s(d.status);
    return {
      refPayco: s(d.referencePayco),
      codResponse: STATUS_CODES[status.toLowerCase()] ?? 3,
      state: status,
      amount: Math.round(Number(d.amount ?? 0)),
      currency: s(d.currency),
      invoice: s(d.bill),
      extra1: s(extras.extra1),
      extra2: s(extras.extra2),
      extra3: s(extras.extra3),
      method: s(d.franchise) || s(d.bank),
      // En producción llega test = 2; las de prueba, 1 / true
      isTest: d.test === 1 || d.test === true || s(d.test) === "1" || s(d.test).toLowerCase() === "true",
    };
  } catch (error) {
    console.error("[epayco] Error consultando la transacción:", error);
    return null;
  }
}

async function validatePublic(refPayco: string): Promise<EpaycoTransaction | null> {
  try {
    const res = await fetch(`https://secure.epayco.co/validation/v1/reference/${encodeURIComponent(refPayco)}`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    // Una referencia inexistente responde 200 con { status: false, ... }: solo valen respuestas
    // que traen los datos de la transacción.
    const body = (await res.json()) as { success?: boolean; status?: boolean; data?: Record<string, unknown> };
    const d = body.data;
    if (body.success === false || body.status === false || !d || !d.x_ref_payco) return null;
    const s = (k: string) => (d[k] === undefined || d[k] === null ? "" : String(d[k]));
    return {
      refPayco: s("x_ref_payco"),
      codResponse: Number(d.x_cod_response ?? d.x_cod_transaction_state ?? 0),
      state: s("x_transaction_state") || s("x_response"),
      amount: Math.round(Number(d.x_amount ?? 0)),
      currency: s("x_currency_code"),
      invoice: s("x_id_invoice") || s("x_invoice"),
      extra1: s("x_extra1"),
      extra2: s("x_extra2"),
      extra3: s("x_extra3"),
      method: s("x_franchise") || s("x_bank_name"),
      isTest: s("x_test_request") === "TRUE" || s("x_test_request") === "true",
    };
  } catch (error) {
    console.error("[epayco] Error validando transacción:", error);
    return null;
  }
}

/** Lee el cuerpo del webhook: ePayco envía formulario (x-www-form-urlencoded) o JSON. */
export async function readWebhookBody(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    const json = (await request.json()) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(json).map(([k, v]) => [k, v == null ? "" : String(v)]));
  }
  const text = await request.text();
  return Object.fromEntries(new URLSearchParams(text));
}
