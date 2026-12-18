import { describe, expect, it } from "vitest";
import { aplicarDecision, cruzar, indiceEstudiantes, type EstudianteCruce } from "@/lib/convocatorias/cruce";
import { claveNombre, clavesCelular, leerCiudad, normCorreo, normDocumento, normNombre } from "@/lib/convocatorias/normalizar";

const EST: EstudianteCruce[] = [
  { id: "a", documento: "0958819393", nombre: "María José Rodríguez Peña", correo: "Maria.Rodriguez@Gmail.com", celular: "0991234567", ciudad: "Guayaquil" },
  { id: "b", documento: "1042251046", nombre: "Carlos Andrés Díaz", correo: "carlos.diaz@gmail.com", celular: "3001112233", ciudad: "Barranquilla" },
  { id: "c", documento: "4001", nombre: "Camila Suárez Olivera", correo: "camila.s@gmail.com", celular: "+598 99 123 456", ciudad: "Uruguay" },
  // Dos estudiantes que comparten correo (hermanos): el correo no decide.
  { id: "d", documento: "5001", nombre: "Pedro Ruiz", correo: "familia.ruiz@gmail.com", celular: "", ciudad: "Cali" },
  { id: "e", documento: "5002", nombre: "Juan Ruiz", correo: "familia.ruiz@gmail.com", celular: "", ciudad: "Cali" },
];
const ix = indiceEstudiantes(EST);

describe("normalización", () => {
  it("documento: sin puntos, guiones ni espacios, mayúsculas y sin ceros a la izquierda", () => {
    expect(normDocumento("1.042.251-046")).toBe("1042251046");
    expect(normDocumento("0958819393")).toBe(normDocumento("958819393"));
    expect(normDocumento(" ba751184 ")).toBe("BA751184");
    expect(normDocumento("8-1060-2235")).toBe("810602235");
    expect(normDocumento("")).toBe("");
  });
  it("correo: minúsculas y sin espacios", () => {
    expect(normCorreo("  Ana.Perez @Gmail.COM ")).toBe("ana.perez@gmail.com");
  });
  it("celular: solo dígitos, con y sin indicativo, sin el 0 nacional", () => {
    expect(clavesCelular("+57 300 111 2233")).toEqual(expect.arrayContaining(["573001112233", "3001112233"]));
    expect(clavesCelular("57+ 300 1112233")).toContain("3001112233");
    expect(clavesCelular("099 123 456")).toContain("99123456");
    expect(clavesCelular("+598 99 123 456")).toContain("99123456");
    expect(clavesCelular("+593 0978717923")).toContain("978717923");
    expect(clavesCelular("00507 6123 4567")).toContain("61234567");
    expect(clavesCelular("3160729782/3155425899")).toContain("3160729782");
    expect(clavesCelular("12345")).toEqual([]);
  });
  it("nombre: sin tildes, sin mayúsculas, espacios simples; el orden de las palabras no importa", () => {
    expect(normNombre("  JOSÉ   Ñandú  ")).toBe("jose nandu");
    expect(claveNombre("Díaz Carlos Andrés")).toBe(claveNombre("carlos andres DIAZ"));
  });
  it("ciudad del formulario: 'Ciudad — País' al catálogo y al país", () => {
    expect(leerCiudad("Paysandú — Uruguay")).toMatchObject({ ciudad: "Paysandú", pais: "Uruguay", catalogo: "Uruguay" });
    expect(leerCiudad("Bogotá — Colombia")).toMatchObject({ pais: "Colombia", catalogo: "Bogotá D.C." });
    expect(leerCiudad("Ciudad de Panamá — Panamá")).toMatchObject({ pais: "Panamá", catalogo: "Ciudad de Panamá" });
    expect(leerCiudad("Montería — Colombia")).toMatchObject({ ciudad: "Montería", pais: "Colombia", catalogo: null });
    expect(leerCiudad("Cali")).toMatchObject({ pais: "Colombia", catalogo: "Cali" });
  });
});

describe("cruce con estudiantes 2026", () => {
  it("1) por documento (embajadores), aunque falte el 0 inicial", () => {
    expect(cruzar({ documento: "958819393", correo: "otro@gmail.com" }, ix)).toEqual({ estado: "estudiante_2026", tipo: "documento", estudianteId: "a" });
  });
  it("2) por correo, sin importar mayúsculas ni espacios", () => {
    expect(cruzar({ correo: " MARIA.rodriguez@gmail.com" }, ix)).toEqual({ estado: "estudiante_2026", tipo: "correo", estudianteId: "a" });
  });
  it("el documento gana sobre el correo", () => {
    expect(cruzar({ documento: "1042251046", correo: "maria.rodriguez@gmail.com" }, ix).estudianteId).toBe("b");
  });
  it("3) por celular, con o sin indicativo", () => {
    expect(cruzar({ correo: "nuevo@gmail.com", celular: "+57 300 111 2233" }, ix)).toEqual({ estado: "estudiante_2026", tipo: "celular", estudianteId: "b" });
    expect(cruzar({ celular: "099 123 456" }, ix)).toMatchObject({ tipo: "celular", estudianteId: "c" });
    expect(cruzar({ celular: "+593 99 123 4567" }, ix)).toMatchObject({ tipo: "celular", estudianteId: "a" });
  });
  it("4) solo nombre + ciudad: posible coincidencia", () => {
    expect(cruzar({ nombre: "maria jose rodriguez peña", correo: "x@gmail.com", celular: "0911111111", ciudadCatalogo: "Guayaquil" }, ix))
      .toEqual({ estado: "posible", tipo: "nombre_ciudad", estudianteId: "a" });
  });
  it("mismo nombre en otra ciudad: no está en 2026", () => {
    expect(cruzar({ nombre: "María José Rodríguez Peña", ciudadCatalogo: "Quito" }, ix).estado).toBe("no_2026");
  });
  it("sin ninguna coincidencia: no está en 2026", () => {
    expect(cruzar({ documento: "999", correo: "nadie@gmail.com", celular: "3157776655", nombre: "Nadie Nunca", ciudadCatalogo: "Cali" }, ix))
      .toEqual({ estado: "no_2026", tipo: null, estudianteId: null });
  });
  it("un correo compartido por dos estudiantes no decide", () => {
    expect(cruzar({ correo: "familia.ruiz@gmail.com" }, ix).estado).toBe("no_2026");
    expect(cruzar({ correo: "familia.ruiz@gmail.com", nombre: "Juan Ruiz", ciudadCatalogo: "Cali" }, ix)).toMatchObject({ estado: "posible", estudianteId: "e" });
  });
  it("un nombre de una sola palabra no basta", () => {
    expect(indiceEstudiantes([{ id: "z", documento: "1", nombre: "Pedro", correo: "", celular: "", ciudad: "Cali" }]) && cruzar({ nombre: "Pedro", ciudadCatalogo: "Cali" }, indiceEstudiantes([{ id: "z", documento: "1", nombre: "Pedro", correo: "", celular: "", ciudad: "Cali" }])).estado).toBe("no_2026");
  });
  it("confirmar o descartar una posible coincidencia", () => {
    const p = cruzar({ nombre: "Carlos Andrés Díaz", ciudadCatalogo: "Barranquilla" }, ix);
    expect(p.estado).toBe("posible");
    expect(aplicarDecision(p, { decision: "confirmada", estudianteId: "b" })).toEqual({ estado: "estudiante_2026", tipo: "confirmada", estudianteId: "b" });
    expect(aplicarDecision(p, { decision: "descartada", estudianteId: "b" })).toEqual({ estado: "no_2026", tipo: null, estudianteId: null });
    // Una decisión sobre otro estudiante (la lista cambió) no aplica.
    expect(aplicarDecision(p, { decision: "confirmada", estudianteId: "a" })).toBe(p);
  });
});
