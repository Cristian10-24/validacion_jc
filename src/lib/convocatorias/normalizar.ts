// Convocatorias internas 2027 · normalización. Funciones PURAS (servidor, interfaz y pruebas).
// No dependen de Mongo ni de los otros módulos salvo utilidades de solo lectura.
import { resolverCiudad } from "@/lib/testimonios/ciudades";

/** Texto sin tildes, en minúsculas, con espacios simples. */
export const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Nombre para comparar: sin tildes ni mayúsculas, solo letras y espacios simples. */
export function normNombre(v: unknown): string {
  return sinTildes(String(v ?? "")).toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
}

/** Mismo nombre aunque cambie el orden de las palabras ("lopez ana" = "ana lopez"). */
export const claveNombre = (v: unknown) => normNombre(v).split(" ").filter(Boolean).sort().join(" ");

/** Correo en minúsculas y sin espacios. */
export const normCorreo = (v: unknown) => String(v ?? "").replace(/\s+/g, "").toLowerCase();

/**
 * Documento para comparar: solo letras y dígitos, en mayúsculas y SIN ceros a la izquierda
 * (en Ecuador la cédula empieza por 0 y a veces se escribe sin él: 0958819393 = 958819393).
 */
export function normDocumento(v: unknown): string {
  return String(v ?? "").replace(/[^0-9a-zA-Z]/g, "").toUpperCase().replace(/^0+(?=.)/, "");
}

/** Indicativos de los países del programa. */
export const INDICATIVOS = ["57", "507", "593", "598"] as const;

/** Solo dígitos. Si escribieron dos números ("300…/315…"), se usa el primero. */
export function digitosCelular(v: unknown): string {
  const primero = String(v ?? "").split(/[\/;,]| y | o /i)[0] ?? "";
  let d = primero.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  return d;
}

/**
 * Claves de comparación de un celular, con y sin indicativo y sin el 0 nacional:
 *   "+57 300 111 2233" → {573001112233, 3001112233}; "099 123 456" → {099123456, 99123456}.
 * Dos celulares coinciden si comparten alguna clave. Se ignoran claves de menos de 7 dígitos.
 */
export function clavesCelular(v: unknown): string[] {
  const d = digitosCelular(v);
  if (d.length < 7) return [];
  const out = new Set<string>([d, d.replace(/^0/, "")]);
  for (const cc of INDICATIVOS) {
    if (d.startsWith(cc) && d.length - cc.length >= 7) out.add(d.slice(cc.length).replace(/^0/, ""));
  }
  return [...out].filter((k) => k.length >= 7);
}

/** País del catálogo de ciudades del programa. */
export const PAIS_DE_CIUDAD: Readonly<Record<string, string>> = {
  Barranquilla: "Colombia", "Bogotá D.C.": "Colombia", Cali: "Colombia", Cartagena: "Colombia", Medellín: "Colombia",
  "Ciudad de Panamá": "Panamá", Guayaquil: "Ecuador", Quito: "Ecuador", Uruguay: "Uruguay",
};

const PAISES_CONOCIDOS = ["Colombia", "Panamá", "Ecuador", "Uruguay"];

export type CiudadFormulario = {
  /** Texto tal como lo escribieron ("Paysandú — Uruguay"). */
  texto: string;
  /** Parte de la ciudad ("Paysandú"). */
  ciudad: string;
  /** País escrito o deducido de la ciudad; "" si no se sabe. */
  pais: string;
  /** Ciudad del catálogo del programa (para el alcance del monitor), o null. */
  catalogo: string | null;
};

/** "Ciudad — País" (las opciones del formulario) o solo la ciudad. Tolera guiones normales y largos. */
export function leerCiudad(v: unknown): CiudadFormulario {
  const texto = String(v ?? "").replace(/\s+/g, " ").trim();
  const partes = texto.split(/\s+[—–-]\s+/);
  const ciudad = (partes[0] ?? "").trim();
  const paisTxt = partes.length > 1 ? partes.slice(1).join(" ").trim() : "";
  const catalogo = resolverCiudad(ciudad).ciudad ?? (/^bogota$/i.test(sinTildes(ciudad)) ? "Bogotá D.C." : null);
  const paisEscrito = PAISES_CONOCIDOS.find((p) => sinTildes(p).toLowerCase() === sinTildes(paisTxt).toLowerCase()) ?? paisTxt;
  // Uruguay: el catálogo usa el país como "ciudad" (sedes Colonia/Paysandú).
  const catalogoFinal = catalogo ?? (sinTildes(paisEscrito).toLowerCase() === "uruguay" ? "Uruguay" : null);
  const pais = paisEscrito || (catalogoFinal ? PAIS_DE_CIUDAD[catalogoFinal] ?? "" : "");
  return { texto, ciudad, pais, catalogo: catalogoFinal };
}

/** dd/mm/aaaa (con o sin hora) → { y, m, d } o null si no es una fecha real. */
export function leerFecha(v: unknown): { y: number; m: number; d: number } | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v ?? "").trim());
  if (!m) return null;
  const d = +m[1], mes = +m[2], y = +m[3];
  const f = new Date(Date.UTC(y, mes - 1, d));
  if (f.getUTCFullYear() !== y || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== d) return null;
  return { y, m: mes, d };
}

/** "aaaa-mm-dd" de la marca temporal (dd/mm/aaaa hh:mm:ss), para filtrar por fecha. "" si no se puede leer. */
export function diaDeMarca(marca: unknown): string {
  const f = leerFecha(marca);
  return f ? `${f.y}-${String(f.m).padStart(2, "0")}-${String(f.d).padStart(2, "0")}` : "";
}

/** Milisegundos de la marca temporal (hora del formulario tratada como UTC: solo sirve para ordenar). */
export function msDeMarca(marca: unknown): number {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(String(marca ?? "").trim());
  if (!m) return 0;
  return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
}

/** Hoy en Colombia como "aaaa-mm-dd" (la marca temporal del formulario está en esa zona). */
export function hoyColombia(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}

/** Respuesta afirmativa ("Sí", "Si tengo disponibilidad", "Sí, autorizo…"). Una negación explícita gana. */
export function esSi(v: unknown): boolean {
  const t = sinTildes(String(v ?? "")).toLowerCase().trim();
  if (!t || /^no\b/.test(t) || /\bno (autorizo|tengo|puedo)\b/.test(t)) return false;
  return /^si\b/.test(t);
}
