// lib/epayco.ts validateTransaction: la única fuente de verdad para aprobar pagos.

import { validateTransaction } from "@/lib/epayco";

const fetchMock = jest.fn();
beforeEach(() => {
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.spyOn(console, "error").mockImplementation(() => {});
});

const reply = (body: unknown, ok = true) => fetchMock.mockResolvedValueOnce({ ok, json: async () => body });

describe("validateTransaction", () => {
  it.each(["", "../../admin", "abc/def", "a b", "x".repeat(65), "1?x=1", "1#"])(
    "no llama a ePayco con una referencia mal formada (%j)",
    async (ref) => {
      await expect(validateTransaction(ref)).resolves.toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("consulta la API oficial de validación", async () => {
    reply({ success: true, data: { x_ref_payco: "123" } });
    await validateTransaction("123");
    expect(fetchMock).toHaveBeenCalledWith("https://secure.epayco.co/validation/v1/reference/123", expect.anything());
  });

  it("referencia inexistente (200 con status false) → null", async () => {
    reply({ success: true, status: false, data: {} });
    await expect(validateTransaction("999")).resolves.toBeNull();
  });

  it("respuesta sin x_ref_payco → null", async () => {
    reply({ success: true, data: { x_amount: "69900" } });
    await expect(validateTransaction("999")).resolves.toBeNull();
  });

  it("error HTTP o de red → null", async () => {
    reply({}, false);
    await expect(validateTransaction("1")).resolves.toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("red"));
    await expect(validateTransaction("1")).resolves.toBeNull();
  });

  it("normaliza la transacción", async () => {
    reply({
      success: true,
      data: {
        x_ref_payco: 555,
        x_cod_response: "1",
        x_amount: "69900.00",
        x_currency_code: "COP",
        x_id_invoice: "BRSY-PIZZA-1",
        x_extra1: "BRSY-PIZZA-1",
        x_extra2: "suscripcion",
        x_extra3: "pizza",
        x_franchise: "VS",
        x_test_request: "TRUE",
      },
    });
    await expect(validateTransaction("555")).resolves.toMatchObject({
      refPayco: "555",
      codResponse: 1,
      amount: 69900,
      currency: "COP",
      invoice: "BRSY-PIZZA-1",
      extra2: "suscripcion",
      extra3: "pizza",
      isTest: true,
    });
  });

  describe("respaldo con la API autenticada de la cuenta que cobró", () => {
    const creds = { publicKey: "pub", privateKey: "priv" };
    const publicDown = () => reply({ status: false, message: "Error de datos o conexión.", data: { status: "error" } });
    const login = () => reply({ token: "tok" });

    it("sin llaves no consulta nada más", async () => {
      publicDown();
      await expect(validateTransaction("391951994")).resolves.toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("normaliza el detalle de una transacción aceptada", async () => {
      publicDown();
      login();
      reply({
        success: true,
        data: {
          referencePayco: 392981560, status: "Aceptada", amount: 69900, currency: "COP", test: 2,
          bill: "BRSY-PIZZA-1", franchise: "PSE", bank: "NEQUI",
          extras: { extra1: "BRSY-PIZZA-1", extra2: "suscripcion", extra3: "pizza" },
        },
      });
      await expect(validateTransaction("392981560", creds)).resolves.toEqual({
        refPayco: "392981560", codResponse: 1, state: "Aceptada", amount: 69900, currency: "COP",
        invoice: "BRSY-PIZZA-1", extra1: "BRSY-PIZZA-1", extra2: "suscripcion", extra3: "pizza",
        method: "PSE", isTest: false,
      });
      expect(fetchMock).toHaveBeenLastCalledWith(
        "https://apify.epayco.co/transaction/detail",
        expect.objectContaining({ body: JSON.stringify({ filter: { referencePayco: 392981560 } }) }),
      );
    });

    it.each([["Cancelada", 4], ["Rechazada", 2], ["Pendiente", 3], ["Fallida", 4], ["Otra cosa", 3]])(
      "estado %s → código %i (nunca aprobado)",
      async (status, code) => {
        publicDown();
        login();
        reply({ success: true, data: { referencePayco: 1, status, amount: 69900, test: 2, extras: {} } });
        await expect(validateTransaction("1", creds)).resolves.toMatchObject({ codResponse: code });
      },
    );

    it("marca las transacciones de prueba", async () => {
      publicDown();
      login();
      reply({ success: true, data: { referencePayco: 7, status: "Aceptada", amount: 1, test: 1, extras: {} } });
      await expect(validateTransaction("7", creds)).resolves.toMatchObject({ isTest: true });
    });

    it("transacción que no es de esa cuenta, llaves inválidas o ref no numérica → null", async () => {
      publicDown();
      login();
      reply({ success: false, data: { totalerrores: 1, errores: [] } });
      await expect(validateTransaction("999999999", creds)).resolves.toBeNull();

      publicDown();
      reply({});
      await expect(validateTransaction("5", creds)).resolves.toBeNull();

      fetchMock.mockClear();
      publicDown();
      await expect(validateTransaction("ABC-1", creds)).resolves.toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});
