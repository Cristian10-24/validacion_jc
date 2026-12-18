import { describe, expect, it } from "vitest";
import { alertaCelular, alertaCorreo, alertasNacimiento, duplicados } from "@/lib/convocatorias/alertas";
import { indiceEstudiantes } from "@/lib/convocatorias/cruce";
import { armarFilas, filtrar, inicioFranja, resumir } from "@/lib/convocatorias/resumen";
import { filaEmbajador, filaMonitor } from "./convocatorias-datos";

const HOY = { y: 2026, m: 12, d: 18 };

describe("alertas", () => {
  it("fecha de nacimiento imposible o que contradice 18 años o más", () => {
    expect(alertasNacimiento("20/11/2026", "Sí", HOY)[0]?.tipo).toBe("nacimiento_imposible");
    expect(alertasNacimiento("31/02/2000", "Sí", HOY)[0]?.tipo).toBe("nacimiento_imposible");
    expect(alertasNacimiento("hace años", "Sí", HOY)[0]?.tipo).toBe("nacimiento_imposible");
    expect(alertasNacimiento("15/06/2010", "Sí", HOY)[0]?.tipo).toBe("contradice_18");
    expect(alertasNacimiento("01/02/2009", "Sí", HOY)).toEqual([]); // cumple 18 justo el 1/02/2027
    expect(alertasNacimiento("29/03/2007", "Sí", HOY)).toEqual([]);
    expect(alertasNacimiento("15/06/2010", "No", HOY)).toEqual([]);
  });
  it("correo mal escrito", () => {
    expect(alertaCorreo("ana@gmial.com")[0]?.detalle).toContain("gmail.com");
    expect(alertaCorreo("ana.gmail.com")[0]?.tipo).toBe("correo");
    expect(alertaCorreo("ana@gmail.com")).toEqual([]);
  });
  it("celular incompleto según el país", () => {
    expect(alertaCelular("300111223", "Colombia")[0]?.tipo).toBe("celular");
    expect(alertaCelular("3001112233", "Colombia")).toEqual([]);
    expect(alertaCelular("+57 300 111 2233", "Colombia")).toEqual([]);
    expect(alertaCelular("099320443", "Uruguay")).toEqual([]);
    expect(alertaCelular("+593 0978717923", "Ecuador")).toEqual([]);
    expect(alertaCelular("62607698", "Panamá")).toEqual([]);
    expect(alertaCelular("12345", "Panamá")[0]?.tipo).toBe("celular");
  });
  it("duplicados de la misma persona dentro del mismo formulario", () => {
    const d = duplicados([
      { id: "1", formulario: "monitores", documento: "", correo: "a@gmail.com", celular: "3001112233" },
      { id: "2", formulario: "monitores", documento: "", correo: "A@gmail.com ", celular: "" },
      { id: "3", formulario: "embajadores", documento: "1", correo: "a@gmail.com", celular: "" },
      { id: "4", formulario: "monitores", documento: "", correo: "otro@gmail.com", celular: "+57 3001112233" },
    ]);
    expect(d.get("1")?.sort()).toEqual(["2", "4"]);
    expect(d.has("3")).toBe(false);
  });
});

describe("filas e indicadores", () => {
  const ix = indiceEstudiantes([{ id: "s1", documento: "1234567890", nombre: "Luis Gómez", correo: "luis@gmail.com", celular: "3009998877", ciudad: "Barranquilla" }]);
  const info = new Map([["s1", { nombre: "Luis Gómez", ciudad: "Barranquilla", sede: null, monitor: "Monitora Demo" }]]);
  const filas = armarFilas([
    { id: "r1", clave: "k1", formulario: "embajadores", original: filaEmbajador() },
    { id: "r2", clave: "k2", formulario: "monitores", original: filaMonitor({ nacimiento: "20/11/2026", ciudad: "Paysandú — Uruguay", celular: "099320443", marca: "18/12/2026 09:00:00" }) },
    { id: "r3", clave: "k3", formulario: "monitores", original: filaMonitor({ correo: "otra@gmail.com", celular: "3157776655", marca: "16/12/2026 10:00:00" }) },
  ], ix, info, new Map(), HOY);

  it("cruza y muestra ciudad y monitor de la app para el estudiante 2026", () => {
    const r1 = filas.find((f) => f.id === "r1")!;
    expect(r1).toMatchObject({ estado: "estudiante_2026", tipo: "documento", ciudad: "Barranquilla", pais: "Colombia", ambito: "Barranquilla" });
    expect(r1.estudiante?.monitor).toBe("Monitora Demo");
  });
  it("los demás: la ciudad del formulario", () => {
    expect(filas.find((f) => f.id === "r2")).toMatchObject({ estado: "no_2026", ciudad: "Uruguay", pais: "Uruguay", ciudadFormulario: "Paysandú — Uruguay" });
  });
  it("indicadores por formulario, respuestas de hoy y no autorizados", () => {
    const r = resumir(filas, "2026-12-18", { monitores: { noAutorizan: 1, sinTerminar: 2 }, embajadores: { noAutorizan: 0, sinTerminar: 0 } });
    expect(r.indicadores.monitores).toEqual({ total: 2, estudiante_2026: 0, posible: 0, no_2026: 2, hoy: 1, noAutorizan: 1, sinTerminar: 2 });
    expect(r.indicadores.embajadores).toMatchObject({ total: 1, estudiante_2026: 1 });
    expect(r.embajadores.quieren).toBe(1);
    expect(r.ubicaciones.find((u) => u.ciudad === "Barranquilla")).toMatchObject({ embajadores: 1, embajadores2026: 1 });
    expect(r.monitores.virtual.porDia.Martes).toBe(2);
    expect(r.monitores.virtual.franjas).toEqual(["12–2 p. m.", "4–6 p. m."]);
    expect(r.alertas.nacimiento_imposible).toBe(1);
  });
  it("filtros de la tabla", () => {
    expect(filtrar(filas, { formulario: "monitores" })).toHaveLength(2);
    expect(filtrar(filas, { pais: "Uruguay" }).map((f) => f.id)).toEqual(["r2"]);
    expect(filtrar(filas, { desde: "2026-12-17", hasta: "2026-12-17" }).map((f) => f.id)).toEqual(["r1"]);
    expect(filtrar(filas, { q: "monitora demo" }).map((f) => f.id)).toEqual(["r1"]);
    expect(filtrar(filas, { alertas: "1" }).map((f) => f.id)).toContain("r2");
  });
  it("ordena las franjas por hora de inicio", () => {
    expect(["6–8 p. m.", "10 a. m.–12 m.", "12–2 p. m.", "8–10 a. m.", "2–4 p. m."].sort((a, b) => inicioFranja(a) - inicioFranja(b)))
      .toEqual(["8–10 a. m.", "10 a. m.–12 m.", "12–2 p. m.", "2–4 p. m.", "6–8 p. m."]);
  });
});
