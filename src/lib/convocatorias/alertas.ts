// Convocatorias internas 2027 · alertas de datos dudosos. Funciones PURAS.
import { checkEmail } from "@/lib/validation/email";
import { clavesCelular, digitosCelular, esSi, INDICATIVOS, leerFecha, normCorreo, normDocumento } from "./normalizar";

export type TipoAlerta = "nacimiento_imposible" | "contradice_18" | "correo" | "celular" | "duplicada";
export const ALERTA_TXT: Record<TipoAlerta, string> = {
  nacimiento_imposible: "Fecha de nacimiento imposible",
  contradice_18: "Contradice \"18 años o más\"",
  correo: "Correo mal escrito",
  celular: "Celular incompleto",
  duplicada: "Respuesta duplicada",
};
export type Alerta = { tipo: TipoAlerta; detalle: string };

/** Fecha de referencia del formulario: "¿cumplirás los 18 años antes del 1 de febrero de 2027?". */
export const FECHA_18 = { y: 2027, m: 2, d: 1 } as const;

const edadEn = (n: { y: number; m: number; d: number }, ref: { y: number; m: number; d: number }) =>
  ref.y - n.y - (ref.m < n.m || (ref.m === n.m && ref.d < n.d) ? 1 : 0);

/** Fecha de nacimiento (solo monitores): imposible (no es fecha, futura, menor de 10 o mayor de 90) o contradice "18 años o más". */
export function alertasNacimiento(nacimiento: string, mayor18: string, hoy: { y: number; m: number; d: number }): Alerta[] {
  if (!nacimiento.trim()) return [];
  const n = leerFecha(nacimiento);
  if (!n) return [{ tipo: "nacimiento_imposible", detalle: `"${nacimiento}" no es una fecha válida` }];
  const edadHoy = edadEn(n, hoy);
  if (edadHoy < 10 || edadHoy > 90) return [{ tipo: "nacimiento_imposible", detalle: `${nacimiento} (${edadHoy < 0 ? "fecha futura" : `${edadHoy} años`})` }];
  const edad18 = edadEn(n, FECHA_18);
  if (esSi(mayor18) && edad18 < 18) return [{ tipo: "contradice_18", detalle: `Dijo que sí, pero el 1/02/2027 tendrá ${edad18} años` }];
  return [];
}

export function alertaCorreo(correo: string): Alerta[] {
  if (!correo.trim()) return [{ tipo: "correo", detalle: "Sin correo" }];
  const c = checkEmail(correo);
  if (!c.valid) return [{ tipo: "correo", detalle: `"${c.email}" no tiene formato de correo` }];
  if (c.suggestion) return [{ tipo: "correo", detalle: `¿Quiso decir ${c.suggestion}?` }];
  return [];
}

/** Dígitos del número nacional esperados por indicativo (Colombia 10, Panamá 8, Ecuador 9, Uruguay 8). */
const NACIONAL: Record<string, number> = { "57": 10, "507": 8, "593": 9, "598": 8 };
const PAIS_INDICATIVO: Record<string, string> = { Colombia: "57", Panamá: "507", Ecuador: "593", Uruguay: "598" };

/** Celular incompleto o con dígitos de más para el país de la persona. */
export function alertaCelular(celular: string, pais: string): Alerta[] {
  if (!celular.trim()) return [{ tipo: "celular", detalle: "Sin celular" }];
  let d = digitosCelular(celular);
  if (d.length < 7) return [{ tipo: "celular", detalle: `"${celular}" tiene ${d.length} dígitos` }];
  const ccPais = PAIS_INDICATIVO[pais];
  // Quita el indicativo que traiga (primero el del país) y el 0 nacional.
  const cc = [ccPais, ...INDICATIVOS].find((x) => x && d.startsWith(x) && d.length - x.length >= 7 && d.length > (NACIONAL[x] ?? 0));
  if (cc) d = d.slice(cc.length);
  d = d.replace(/^0/, "");
  const esperado = NACIONAL[cc ?? ccPais ?? ""];
  if (esperado && d.length !== esperado) return [{ tipo: "celular", detalle: `"${celular}": ${d.length} dígitos (se esperan ${esperado})` }];
  return [];
}

/** Identidades de una persona para detectar duplicados dentro del mismo formulario. */
export function clavesPersona(r: { documento: string; correo: string; celular: string }): string[] {
  const out: string[] = [];
  const doc = normDocumento(r.documento);
  if (doc) out.push(`d:${doc}`);
  const correo = normCorreo(r.correo);
  if (correo) out.push(`c:${correo}`);
  const cel = clavesCelular(r.celular).sort((a, b) => a.length - b.length)[0];
  if (cel) out.push(`t:${cel}`);
  return out;
}

/**
 * Agrupa respuestas de la misma persona (mismo documento, correo o celular) dentro de cada formulario.
 * Devuelve id → ids de las otras respuestas de esa persona.
 */
export function duplicados<R extends { id: string; formulario: string; documento: string; correo: string; celular: string }>(filas: readonly R[]): Map<string, string[]> {
  // Unión-búsqueda sencilla sobre las claves compartidas.
  const padre = new Map<string, string>();
  const raiz = (x: string): string => { const p = padre.get(x) ?? x; if (p === x) return x; const r = raiz(p); padre.set(x, r); return r; };
  const dueño = new Map<string, string>();
  for (const f of filas) {
    padre.set(f.id, f.id);
    for (const k of clavesPersona(f)) {
      const kk = `${f.formulario}|${k}`;
      const otro = dueño.get(kk);
      if (otro) padre.set(raiz(f.id), raiz(otro));
      else dueño.set(kk, f.id);
    }
  }
  const grupos = new Map<string, string[]>();
  for (const f of filas) { const r = raiz(f.id); grupos.set(r, [...(grupos.get(r) ?? []), f.id]); }
  const out = new Map<string, string[]>();
  for (const ids of grupos.values()) if (ids.length > 1) for (const id of ids) out.set(id, ids.filter((x) => x !== id));
  return out;
}

export { esSi };
