import { beforeEach, describe, expect, it, vi } from "vitest";
import { filaEmbajador, filaMonitor } from "./convocatorias-datos";

// Base EN MEMORIA: nunca se conecta a Mongo. Se simula solo convocatorias_respuestas (upsert por clave).
const mem = vi.hoisted(() => ({ respuestas: [] as Record<string, unknown>[] }));
vi.mock("@/lib/convocatorias/db", () => ({
  convocatorias: async () => ({
    respuestas: {
      updateOne: async (q: { clave: string }, u: { $set: Record<string, unknown>; $unset?: Record<string, unknown>; $setOnInsert: Record<string, unknown> }) => {
        const ya = mem.respuestas.find((d) => d.clave === q.clave);
        if (ya) { Object.assign(ya, u.$set); for (const k of Object.keys(u.$unset ?? {})) delete ya[k]; return { upsertedCount: 0, modifiedCount: 1 }; }
        mem.respuestas.push({ ...u.$setOnInsert, ...u.$set });
        return { upsertedCount: 1, modifiedCount: 0 };
      },
    },
  }),
}));

const SECRETO = "secreto-de-testimonios-0123456789";
async function post(body: unknown, secreto: string | null = SECRETO, cabecera = "X-Convocatorias-Secret") {
  const { POST } = await import("@/app/api/convocatorias/webhook/route");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (secreto !== null) headers[cabecera] = secreto;
  const res = await POST(new Request("http://localhost/api/convocatorias/webhook", { method: "POST", headers, body: JSON.stringify(body) }));
  return { status: res.status, data: await res.json() };
}

beforeEach(() => {
  mem.respuestas.length = 0;
  delete process.env.CONVOCATORIAS_WEBHOOK_SECRET;
  process.env.TESTIMONIOS_WEBHOOK_SECRET = SECRETO;
});

describe("webhook de convocatorias", () => {
  it("usa el mismo secreto de testimonios (sin credenciales nuevas)", async () => {
    expect((await post({ formulario: "monitores", fila: 2, respuesta: filaMonitor() })).status).toBe(200);
    expect(mem.respuestas).toHaveLength(1);
  });
  it("sin secreto configurado: 503; secreto incorrecto: 401", async () => {
    expect((await post({ formulario: "monitores", respuesta: filaMonitor() }, "otro")).status).toBe(401);
    expect((await post({ formulario: "monitores", respuesta: filaMonitor() }, null)).status).toBe(401);
    delete process.env.TESTIMONIOS_WEBHOOK_SECRET;
    expect((await post({ formulario: "monitores", respuesta: filaMonitor() })).status).toBe(503);
    expect(mem.respuestas).toHaveLength(0);
  });
  it("formulario desconocido o cuerpo vacío: 400", async () => {
    expect((await post({ formulario: "otro", respuesta: filaMonitor() })).status).toBe(400);
    expect((await post({})).status).toBe(400);
  });
  it("upsert por marca temporal + correo: reenviar no duplica", async () => {
    const lote = { formulario: "embajadores", respuestas: [{ fila: 2, respuesta: filaEmbajador() }, { fila: 3, respuesta: filaEmbajador({ correo: "otro@gmail.com" }) }] };
    expect((await post(lote)).data).toMatchObject({ nuevas: 2 });
    expect((await post(lote)).data).toMatchObject({ nuevas: 0, actualizadas: 2 });
    expect(mem.respuestas).toHaveLength(2);
    // El correo con mayúsculas o espacios es la misma respuesta.
    await post({ formulario: "embajadores", respuesta: filaEmbajador({ correo: " LUIS.gomez@gmail.com" }) });
    expect(mem.respuestas).toHaveLength(2);
  });
  it("quien no autoriza: solo se cuenta, no se guardan sus datos", async () => {
    await post({ formulario: "embajadores", respuesta: filaEmbajador({ autoriza: "No autorizo el tratamiento de mis datos personales." }) });
    expect(mem.respuestas[0]).toMatchObject({ autoriza: false, autorizacion: "no" });
    expect(mem.respuestas[0]!.original).toBeUndefined();
    expect(JSON.stringify(mem.respuestas[0])).not.toContain("luis.gomez");
  });
  it("formulario sin terminar (sin respuesta a la autorización): se cuenta aparte y tampoco se guardan sus datos", async () => {
    await post({ formulario: "monitores", respuesta: filaMonitor({ mayor18: "No", autoriza: "", horas: "", martes: "" }) });
    expect(mem.respuestas[0]).toMatchObject({ autoriza: false, autorizacion: "sin_respuesta" });
    expect(mem.respuestas[0]!.original).toBeUndefined();
    await post({ formulario: "monitores", respuesta: filaMonitor({ correo: "otra@gmail.com" }) });
    expect(mem.respuestas[1]).toMatchObject({ autoriza: true, autorizacion: "si" });
  });
  it("sin marca temporal: inválida", async () => {
    const { data } = await post({ formulario: "monitores", respuesta: filaMonitor({ marca: "" }) });
    expect(data).toMatchObject({ invalidas: 1, nuevas: 0 });
  });
});
