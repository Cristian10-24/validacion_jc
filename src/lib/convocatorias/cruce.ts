// Convocatorias internas 2027 · cruce con los estudiantes 2026. Función PURA.
// Orden: documento (solo embajadores lo pide) → correo → celular → nombre completo + ciudad.
// Documento, correo y celular dan "Estudiante 2026". Solo el nombre (con la misma ciudad) da "Posible coincidencia",
// que se confirma o descarta a mano. Un dato que comparten varios estudiantes no decide nada (se pasa al siguiente).
import { claveNombre, clavesCelular, normCorreo, normDocumento } from "./normalizar";

export type EstadoCruce = "estudiante_2026" | "posible" | "no_2026";
export type TipoCoincidencia = "documento" | "correo" | "celular" | "nombre_ciudad" | "confirmada";

export const ESTADO_TXT: Record<EstadoCruce, string> = {
  estudiante_2026: "Estudiante 2026",
  posible: "Posible coincidencia",
  no_2026: "No está en 2026",
};
export const TIPO_TXT: Record<TipoCoincidencia, string> = {
  documento: "Documento", correo: "Correo", celular: "Celular", nombre_ciudad: "Nombre + ciudad", confirmada: "Confirmada a mano",
};

/** Estudiante 2026 tal como lo necesita el cruce (students validados y activos + celular de la lista de testimonios). */
export type EstudianteCruce = {
  id: string;
  documento: string;
  nombre: string;
  correo: string;
  celular: string;
  ciudad: string;           // ciudad del catálogo (Uruguay incluye Colonia y Paysandú)
};

export type IndiceEstudiantes = {
  porId: Map<string, EstudianteCruce>;
  documento: Map<string, string[]>;
  correo: Map<string, string[]>;
  celular: Map<string, string[]>;
  nombre: Map<string, string[]>;
};

function agregar(m: Map<string, string[]>, k: string, id: string) {
  if (!k) return;
  const l = m.get(k);
  if (!l) m.set(k, [id]);
  else if (!l.includes(id)) l.push(id);
}

export function indiceEstudiantes(lista: readonly EstudianteCruce[]): IndiceEstudiantes {
  const ix: IndiceEstudiantes = { porId: new Map(), documento: new Map(), correo: new Map(), celular: new Map(), nombre: new Map() };
  for (const e of lista) {
    ix.porId.set(e.id, e);
    agregar(ix.documento, normDocumento(e.documento), e.id);
    agregar(ix.correo, normCorreo(e.correo), e.id);
    for (const k of clavesCelular(e.celular)) agregar(ix.celular, k, e.id);
    agregar(ix.nombre, claveNombre(e.nombre), e.id);
  }
  return ix;
}

export type DatosCruce = { documento?: string; correo?: string; celular?: string; nombre?: string; ciudadCatalogo?: string | null };
export type ResultadoCruce = { estado: EstadoCruce; tipo: TipoCoincidencia | null; estudianteId: string | null };

const unico = (ids: string[] | undefined) => (ids && ids.length === 1 ? ids[0]! : null);

export function cruzar(d: DatosCruce, ix: IndiceEstudiantes): ResultadoCruce {
  const doc = normDocumento(d.documento);
  if (doc) {
    const id = unico(ix.documento.get(doc));
    if (id) return { estado: "estudiante_2026", tipo: "documento", estudianteId: id };
  }
  const correo = normCorreo(d.correo);
  if (correo) {
    const id = unico(ix.correo.get(correo));
    if (id) return { estado: "estudiante_2026", tipo: "correo", estudianteId: id };
  }
  const cel = new Set(clavesCelular(d.celular).flatMap((k) => ix.celular.get(k) ?? []));
  if (cel.size === 1) return { estado: "estudiante_2026", tipo: "celular", estudianteId: [...cel][0]! };

  const nombre = claveNombre(d.nombre);
  // Un nombre de una sola palabra no basta para sospechar.
  if (nombre.includes(" ") && d.ciudadCatalogo) {
    const mismos = (ix.nombre.get(nombre) ?? []).filter((id) => ix.porId.get(id)?.ciudad === d.ciudadCatalogo);
    if (mismos.length === 1) return { estado: "posible", tipo: "nombre_ciudad", estudianteId: mismos[0]! };
  }
  return { estado: "no_2026", tipo: null, estudianteId: null };
}

/** Decisión manual sobre una posible coincidencia. */
export type Decision = { decision: "confirmada" | "descartada"; estudianteId: string };

/** Aplica la decisión guardada: confirmada → Estudiante 2026; descartada → No está en 2026. Solo afecta a "posible". */
export function aplicarDecision(r: ResultadoCruce, dec: Decision | undefined): ResultadoCruce {
  if (r.estado !== "posible" || !dec || dec.estudianteId !== r.estudianteId) return r;
  return dec.decision === "confirmada"
    ? { estado: "estudiante_2026", tipo: "confirmada", estudianteId: r.estudianteId }
    : { estado: "no_2026", tipo: null, estudianteId: null };
}
