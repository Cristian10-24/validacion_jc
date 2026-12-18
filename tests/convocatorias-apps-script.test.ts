import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { leerRespuesta } from "@/lib/convocatorias/campos";
import { ENC_EMBAJADORES, ENC_MONITORES, filaEmbajador, filaMonitor } from "./convocatorias-datos";

// Ejecuta docs/convocatorias/apps-script.gs (proyecto independiente) con SpreadsheetApp.openById, ScriptApp,
// UrlFetchApp y PropertiesService simulados. Nada sale a Google ni a la app.
const SCRIPT = readFileSync(path.resolve(__dirname, "../docs/convocatorias/apps-script.gs"), "utf8");
const ID_MON = "1KNw_Im2mMrO9g2E26Q6A7vsqjpfY8ruRbGlrrRb4ZSA", ID_EMB = "17GSSrjofKpv8IaQZPCSHUCo_P_2o5cyHTEz5Lg_T7Bs";

type Hoja = { nombre: string; filas: string[][]; form?: boolean };
type Libro = { id: string; nombre: string; hojas: Hoja[] };
const aFila = (enc: string[], o: Record<string, string>) => enc.map((h) => o[h] ?? "");

function libros(): Libro[] {
  return [
    { id: ID_MON, nombre: "Convocatoria monitores (respuestas)", hojas: [
      { nombre: "Notas", filas: [["algo"]] },
      { nombre: "Respuestas de formulario 1", form: true, filas: [ENC_MONITORES, aFila(ENC_MONITORES, filaMonitor({ correo: "uno@gmail.com" })), aFila(ENC_MONITORES, filaMonitor({ correo: "dos@gmail.com", marca: "18/12/2026 10:00:00" }))] },
    ] },
    { id: ID_EMB, nombre: "Embajadores (respuestas)", hojas: [
      { nombre: "Respuestas de formulario 1", form: true, filas: [ENC_EMBAJADORES, aFila(ENC_EMBAJADORES, filaEmbajador())] },
    ] },
  ];
}

const PROPS = {
  CONV_URL: "https://app/api/convocatorias/webhook", CONV_SECRETO: "secreto", CONV_MONITORES_ID: ID_MON, CONV_EMBAJADORES_ID: ID_EMB,
  CONV_MONITORES_HOJA: "Respuestas de formulario 1", CONV_EMBAJADORES_HOJA: "Respuestas de formulario 1",
};

type Trigger = { handler: string; tipo: "form" | "reloj"; fuente: string | null; minutos?: number };

function entorno(props: Record<string, string> = PROPS, ls = libros(), opts: { falla?: (cuerpo: string) => boolean } = {}) {
  const envios: { cuerpo: Record<string, unknown>; headers: Record<string, string> }[] = [], logs: string[] = [];
  const store: Record<string, string> = { ...props };
  const triggers: Trigger[] = [];
  const hojaObj = (l: Libro, h: Hoja) => ({
    getName: () => h.nombre,
    getParent: () => ({ getId: () => l.id, getName: () => l.nombre }),
    getFormUrl: () => (h.form ? "https://docs.google.com/forms/x" : null),
    getLastRow: () => h.filas.length,
    getLastColumn: () => Math.max(0, ...h.filas.map((f) => f.length)),
    getRange: (r: number, c: number, nr = 1, nc = 1) => {
      const vals = h.filas.slice(r - 1, r - 1 + nr).map((f) => Array.from({ length: nc }, (_, i) => f[c - 1 + i] ?? ""));
      return { getDisplayValues: () => vals, getDisplayValue: () => vals[0]?.[0] ?? "" };
    },
  });
  const trigObj = (t: Trigger) => ({ getHandlerFunction: () => t.handler, getEventType: () => (t.tipo === "form" ? "ON_FORM_SUBMIT" : "CLOCK"), getTriggerSourceId: () => t.fuente });
  const sandbox: Record<string, unknown> = {
    console: { log: (m: string) => logs.push(m), warn: (m: string) => logs.push(m), error: (m: string) => logs.push(m) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => store[k] ?? null, setProperty: (k: string, v: string) => { store[k] = v; } }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => { throw new Error("no debe usar la hoja activa"); },
      openById: (id: string) => {
        const l = ls.find((x) => x.id === id);
        if (!l) throw new Error("No se encontró el archivo " + id);
        return { getSheetByName: (n: string) => { const h = l.hojas.find((x) => x.nombre === n); return h ? hojaObj(l, h) : null; }, getSheets: () => l.hojas.map((h) => hojaObj(l, h)) };
      },
    },
    ScriptApp: {
      EventType: { ON_FORM_SUBMIT: "ON_FORM_SUBMIT", CLOCK: "CLOCK" },
      getProjectTriggers: () => triggers.map(trigObj),
      deleteTrigger: (t: ReturnType<typeof trigObj>) => { const i = triggers.findIndex((x) => x.handler === t.getHandlerFunction() && x.fuente === t.getTriggerSourceId()); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: (handler: string) => ({
        forSpreadsheet: (id: string) => ({ onFormSubmit: () => ({ create: () => triggers.push({ handler, tipo: "form", fuente: id }) }) }),
        timeBased: () => ({ everyMinutes: (m: number) => ({ create: () => triggers.push({ handler, tipo: "reloj", fuente: null, minutos: m }) }) }),
      }),
    },
    UrlFetchApp: {
      fetch: (_url: string, o: { payload: string; headers: Record<string, string> }) => {
        if (o.payload !== "{}") envios.push({ cuerpo: JSON.parse(o.payload), headers: o.headers });
        const code = o.payload === "{}" ? 400 : opts.falla?.(o.payload) ? 500 : 200;
        return { getResponseCode: () => code, getContentText: () => JSON.stringify({ invalidas: 0, resultados: [] }) };
      },
    },
    LockService: { getScriptLock: () => ({ waitLock: () => undefined, releaseLock: () => undefined }) },
    Utilities: { sleep: () => undefined },
  };
  vm.createContext(sandbox);
  vm.runInContext(SCRIPT, sandbox);
  const fn = (nombre: string, ...args: unknown[]) => (sandbox[nombre] as (...a: unknown[]) => void)(...args);
  const evento = (libroId: string, hoja: string, fila: number) => {
    const l = ls.find((x) => x.id === libroId)!;
    return { range: { getSheet: () => hojaObj(l, l.hojas.find((h) => h.nombre === hoja)!), getRow: () => fila } };
  };
  return { envios, logs, store, triggers, fn, evento, ls };
}

describe("Apps Script independiente de convocatorias", () => {
  it("convInstalar crea un activador 'al enviar' por hoja y uno cada 10 minutos, sin duplicar", () => {
    const e = entorno();
    e.fn("convInstalar");
    e.fn("convInstalar");
    expect(e.triggers).toEqual([
      { handler: "convAlEnviarMonitores", tipo: "form", fuente: ID_MON },
      { handler: "convAlEnviarEmbajadores", tipo: "form", fuente: ID_EMB },
      { handler: "convSincronizar", tipo: "reloj", fuente: null, minutos: 10 },
    ]);
    expect(e.logs.at(-1)).toContain("Activadores creados: ninguno");
  });

  it("convInstalar rehace un activador que apunta a otro archivo y borra duplicados", () => {
    const e = entorno();
    e.triggers.push({ handler: "convAlEnviarMonitores", tipo: "form", fuente: "ID-VIEJO" }, { handler: "convSincronizar", tipo: "reloj", fuente: null }, { handler: "convSincronizar", tipo: "reloj", fuente: null });
    e.fn("convInstalar");
    expect(e.triggers.filter((t) => t.handler === "convAlEnviarMonitores")).toEqual([{ handler: "convAlEnviarMonitores", tipo: "form", fuente: ID_MON }]);
    expect(e.triggers.filter((t) => t.handler === "convSincronizar")).toHaveLength(1);
  });

  it("cada activador envía su formulario, con todas las columnas por encabezado y el secreto en la cabecera", () => {
    const e = entorno();
    e.fn("convAlEnviarEmbajadores", e.evento(ID_EMB, "Respuestas de formulario 1", 2));
    e.fn("convAlEnviarMonitores", e.evento(ID_MON, "Respuestas de formulario 1", 3));
    expect(e.envios.map((x) => x.cuerpo.formulario)).toEqual(["embajadores", "monitores"]);
    expect(e.envios[0]!.headers["X-Convocatorias-Secret"]).toBe("secreto");
    const mon = e.envios[1]!.cuerpo as { fila: number; respuesta: Record<string, string> };
    expect(mon.fila).toBe(3);
    expect(Object.keys(mon.respuesta)).toHaveLength(ENC_MONITORES.length);
    expect(leerRespuesta(mon.respuesta).correo).toBe("dos@gmail.com");
  });

  it("ignora una respuesta que no viene de la hoja de su activador", () => {
    const e = entorno();
    e.fn("convAlEnviarMonitores", e.evento(ID_EMB, "Respuestas de formulario 1", 2));
    expect(e.envios).toHaveLength(0);
    expect(e.logs.join(" ")).toContain("Envío de otra hoja");
  });

  it("detecta la pestaña de respuestas si el nombre no coincide", () => {
    const e = entorno({ ...PROPS, CONV_MONITORES_HOJA: "Hoja que no existe", CONV_EMBAJADORES_HOJA: "" });
    e.fn("convCargaInicial");
    expect(e.envios.map((x) => [x.cuerpo.formulario, (x.cuerpo.respuestas as unknown[]).length])).toEqual([["monitores", 2], ["embajadores", 1]]);
    expect(e.logs.join(" ")).toContain('No existe la pestaña "Hoja que no existe"');
  });

  it("sin pestaña clara, se detiene con un mensaje que lista las pestañas", () => {
    const ls = libros();
    ls[0]!.hojas = [{ nombre: "A", filas: [["x"]] }, { nombre: "B", filas: [["y"]] }];
    const e = entorno({ ...PROPS, CONV_MONITORES_HOJA: "" }, ls);
    expect(() => e.fn("convProbarConexion")).toThrow(/Pestañas del archivo: "A", "B"/);
  });

  it("convCargaInicial carga las dos hojas; convSincronizar solo manda filas nuevas y las que fallaron", () => {
    const e = entorno();
    e.fn("convCargaInicial");
    expect(e.store.CONV_ULTIMA_FILA_monitores).toBe("3");
    e.envios.length = 0;
    e.fn("convSincronizar");
    expect(e.envios).toHaveLength(0);

    // Llega una fila nueva sin activador: la sincronización la recoge.
    e.ls[0]!.hojas[1]!.filas.push(aFila(ENC_MONITORES, filaMonitor({ correo: "tres@gmail.com", marca: "18/12/2026 11:00:00" })));
    e.fn("convSincronizar");
    expect(e.envios.map((x) => (x.cuerpo.respuestas as { fila: number }[]).map((r) => r.fila))).toEqual([[4]]);
  });

  it("si el envío falla, la fila queda pendiente y se reenvía en la siguiente sincronización", () => {
    let caida = true;
    const e = entorno(PROPS, libros(), { falla: () => caida });
    e.fn("convAlEnviarEmbajadores", e.evento(ID_EMB, "Respuestas de formulario 1", 2));
    expect(JSON.parse(e.store.CONV_PENDIENTES_embajadores!)).toEqual([2]);
    caida = false;
    e.envios.length = 0;
    e.fn("convSincronizar");
    expect(JSON.parse(e.store.CONV_PENDIENTES_embajadores!)).toEqual([]);
    expect(e.envios.some((x) => x.cuerpo.formulario === "embajadores")).toBe(true);
  });

  it("convProbarConexion comprueba las dos hojas y el secreto sin enviar respuestas", () => {
    const e = entorno();
    e.fn("convProbarConexion");
    expect(e.envios).toHaveLength(0);
    expect(e.logs.join(" ")).toMatch(/Monitores 2027.*2 filas.*Embajadores 2027.*1 filas.*Conexión correcta/);
  });

  it("sin propiedades: mensaje claro", () => {
    const e = entorno({ CONV_URL: "x" });
    expect(() => e.fn("convProbarConexion")).toThrow(/CONV_SECRETO, CONV_MONITORES_ID, CONV_EMBAJADORES_ID/);
  });
});
