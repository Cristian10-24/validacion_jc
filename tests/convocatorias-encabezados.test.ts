import { describe, expect, it } from "vitest";
import { faltantes, leerRespuesta, mapearEncabezados, normEncabezado } from "@/lib/convocatorias/campos";
import { ENC_EMBAJADORES, ENC_MONITORES, filaEmbajador, filaMonitor } from "./convocatorias-datos";

describe("lectura por encabezado", () => {
  it("normaliza el encabezado: sin numeración, tildes ni signos", () => {
    expect(normEncabezado("6. Correo electrónico")).toBe("correo electronico");
    expect(normEncabezado("¿Quieres ser embajador para Jóvenes creaTIvos 2027?")).toBe("quieres ser embajador para jovenes creativos 2027");
  });

  it("encuentra todos los campos de los dos formularios reales", () => {
    expect(faltantes("monitores", mapearEncabezados(ENC_MONITORES))).toEqual([]);
    expect(faltantes("embajadores", mapearEncabezados(ENC_EMBAJADORES))).toEqual([]);
  });

  it("no confunde la ciudad donde vive con '¿En qué ciudad fuiste monitor/a?' ni el correo con la herramienta [Correo electrónico]", () => {
    const mapa = mapearEncabezados(ENC_MONITORES);
    expect(mapa.simples.ciudad).toBe("8. ¿En qué ciudad vives?");
    expect(mapa.simples.correo).toBe("6. Correo electrónico");
    expect(mapa.simples.horas).toMatch(/horas semanales/);
    expect(mapa.simples.compromiso).toMatch(/^12\./);
  });

  it("lee bien aunque cambien el orden de las columnas y agreguen preguntas", () => {
    const fila = filaMonitor({ nombre: "Ana Pérez", correo: "ana@gmail.com", virtualMartes: "8–10 a. m." });
    const desordenada = Object.fromEntries([["Pregunta nueva que agregaron", "algo"], ...Object.entries(fila).reverse()]);
    const d = leerRespuesta(desordenada);
    expect(d.nombre).toBe("Ana Pérez");
    expect(d.correo).toBe("ana@gmail.com");
    expect(d.virtual.Martes).toBe("8–10 a. m.");
    expect(d.recursos["Computador funcional"]).toBe("");
    expect(d.marcaTemporal).toBe("17/12/2026 19:13:36");
  });

  it("lee recursos y nivel en herramientas por el texto entre corchetes", () => {
    const fila = filaMonitor();
    for (const h of Object.keys(fila)) {
      if (h.includes("[Internet estable]")) fila[h] = "Acceso parcial";
      if (h.includes("herramientas? [Correo electrónico]")) fila[h] = "Avanzado";
    }
    const d = leerRespuesta(fila);
    expect(d.recursos["Internet estable"]).toBe("Acceso parcial");
    expect(d.herramientas["Correo electrónico"]).toBe("Avanzado");
    expect(d.correo).toBe("ana.perez@gmail.com");
  });

  it("lee aunque renumeren las preguntas", () => {
    const fila = Object.fromEntries(Object.entries(filaMonitor({ correo: "renum@gmail.com" })).map(([h, v]) => [h.replace(/^\d+\./, "31."), v]));
    expect(leerRespuesta(fila).correo).toBe("renum@gmail.com");
  });

  it("embajadores: documento, ciudad y si quiere ser embajador", () => {
    const d = leerRespuesta(filaEmbajador({ documento: "0954887238", ciudad: "Guayaquil — Ecuador", quiere: "Sí" }));
    expect(d).toMatchObject({ documento: "0954887238", ciudad: "Guayaquil — Ecuador", quiereEmbajador: "Sí" });
  });

  it("avisa qué falta si cambian el texto de una pregunta", () => {
    const enc = ENC_EMBAJADORES.map((h) => (h === "Correo electrónico" ? "Email" : h));
    expect(faltantes("embajadores", mapearEncabezados(enc))).toEqual(["correo"]);
  });
});
