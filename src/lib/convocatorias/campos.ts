// Convocatorias internas 2027 · lectura de las respuestas POR ENCABEZADO (nunca por posición).
// El Apps Script envía cada fila como { "texto del encabezado": valor }. Aquí se ubica cada dato por palabras clave
// del encabezado normalizado, así que agregar, quitar o reordenar preguntas en el formulario no rompe nada.
// Funciones PURAS.
import { sinTildes } from "./normalizar";

export const FORMULARIOS = ["monitores", "embajadores"] as const;
export type Formulario = (typeof FORMULARIOS)[number];
export const FORMULARIO_TXT: Record<Formulario, string> = { monitores: "Monitores 2027", embajadores: "Embajadores 2027" };

export const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;
export const RECURSOS = ["Computador funcional", "Internet estable", "Celular con WhatsApp", "Datos móviles y minutos para llamadas"] as const;
export const HERRAMIENTAS = ["Google Sheets", "Google Drive y documentos digitales", "Correo electrónico", "Zoom"] as const;

/** Encabezado comparable: sin numeración inicial ("10. "), sin tildes, minúsculas, solo letras/dígitos. Sin el [corchete]. */
export function normEncabezado(h: string): string {
  const sinCorchete = String(h).replace(/\[[^\]]*\]\s*$/, "");
  return sinTildes(sinCorchete).toLowerCase().replace(/^\s*\d+\s*[.)-]\s*/, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** Texto entre corchetes al final del encabezado ("… [Martes]" → "martes"), normalizado. */
export function corcheteDe(h: string): string {
  const m = /\[([^\]]*)\]\s*$/.exec(String(h));
  return m ? sinTildes(m[1]).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() : "";
}

/** Campos simples: TODAS las palabras deben estar en el encabezado; el primer encabezado que cumple gana. */
const SIMPLES = {
  marcaTemporal: [["marca temporal"]],
  nombre: [["nombres y apellidos"], ["nombre completo"]],
  documento: [["numero de documento"], ["documento de identidad"]],
  correo: [["correo electronico"], ["correo"]],
  celular: [["celular"], ["whatsapp"]],
  ciudad: [["ciudad", "vives"], ["ciudad", "donde"]],
  nacimiento: [["fecha de nacimiento"]],
  mayor18: [["18 anos o mas"], ["18 anos"]],
  horas: [["horas semanales"]],
  martes: [["disponibilidad todos los martes"], ["martes", "reunion semanal"]],
  ocupacion: [["ocupacion"]],
  compromiso: [["compromiso durante toda la cohorte"], ["toda la cohorte"]],
  yaFueMonitor: [["has sido monitor"]],
  autoriza: [["autorizas"]],
  quiereEmbajador: [["quieres ser embajador"]],
} as const satisfies Record<string, readonly (readonly string[])[]>;

export type CampoSimple = keyof typeof SIMPLES;

/** Grupos con [corchete]: disponibilidad por día, recursos y nivel en herramientas. */
const GRUPOS = {
  virtual: ["manera virtual"],
  presencial: ["manera presencial"],
  recursos: ["con que recursos"],
  herramientas: ["nivel de conocimiento"],
} as const;
export type Grupo = keyof typeof GRUPOS;

/** Campos que cada formulario debe tener (para avisar si cambiaron un encabezado). */
export const REQUERIDOS: Record<Formulario, CampoSimple[]> = {
  monitores: ["marcaTemporal", "nombre", "correo", "celular", "ciudad", "nacimiento", "mayor18", "horas", "martes", "compromiso", "yaFueMonitor", "autoriza"],
  embajadores: ["marcaTemporal", "nombre", "documento", "correo", "celular", "ciudad", "quiereEmbajador", "autoriza"],
};

export type Mapa = {
  simples: Partial<Record<CampoSimple, string>>;
  grupos: Record<Grupo, Record<string, string>>; // grupo → clave del corchete normalizada → encabezado original
};

const contiene = (h: string, palabras: readonly string[]) => palabras.every((p) => h.includes(p));

/** Ubica cada campo en los encabezados recibidos. */
export function mapearEncabezados(encabezados: readonly string[]): Mapa {
  const norm = encabezados.map((h) => ({ h, n: normEncabezado(h), c: corcheteDe(h) }));
  const simples: Mapa["simples"] = {};
  for (const [campo, opciones] of Object.entries(SIMPLES) as [CampoSimple, readonly (readonly string[])[]][]) {
    for (const op of opciones) {
      const hit = norm.find((x) => !x.c && contiene(x.n, op) && !Object.values(simples).includes(x.h));
      if (hit) { simples[campo] = hit.h; break; }
    }
  }
  // "correo" genérico no debe tomar el encabezado "[Correo electrónico]" de herramientas: los que llevan corchete se excluyen arriba.
  const grupos = { virtual: {}, presencial: {}, recursos: {}, herramientas: {} } as Mapa["grupos"];
  for (const [g, palabras] of Object.entries(GRUPOS) as [Grupo, readonly string[]][]) {
    for (const x of norm) if (x.c && contiene(x.n, palabras)) grupos[g][x.c] ??= x.h;
  }
  return { simples, grupos };
}

/** Campos requeridos que no se encontraron en los encabezados. */
export function faltantes(formulario: Formulario, mapa: Mapa): CampoSimple[] {
  return REQUERIDOS[formulario].filter((c) => !mapa.simples[c]);
}

const clave = (t: string) => sinTildes(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export type DatosRespuesta = {
  marcaTemporal: string;
  nombre: string;
  documento: string;
  correo: string;
  celular: string;
  ciudad: string;
  nacimiento: string;
  mayor18: string;
  horas: string;
  martes: string;
  ocupacion: string;
  compromiso: string;
  yaFueMonitor: string;
  autoriza: string;
  quiereEmbajador: string;
  virtual: Record<string, string>;      // por día del catálogo DIAS
  presencial: Record<string, string>;
  recursos: Record<string, string>;     // por RECURSOS
  herramientas: Record<string, string>; // por HERRAMIENTAS
};

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim();

/** Lee una respuesta completa ({ encabezado: valor }) a los campos del módulo, por encabezado. */
export function leerRespuesta(original: Record<string, unknown>, mapa: Mapa = mapearEncabezados(Object.keys(original))): DatosRespuesta {
  const s = (c: CampoSimple) => (mapa.simples[c] ? texto(original[mapa.simples[c]!]) : "");
  const g = (grupo: Grupo, catalogo: readonly string[]) =>
    Object.fromEntries(catalogo.map((k) => {
      const h = mapa.grupos[grupo][clave(k)];
      return [k, h ? texto(original[h]) : ""];
    }));
  return {
    marcaTemporal: s("marcaTemporal"), nombre: s("nombre"), documento: s("documento"), correo: s("correo"), celular: s("celular"),
    ciudad: s("ciudad"), nacimiento: s("nacimiento"), mayor18: s("mayor18"), horas: s("horas"), martes: s("martes"),
    ocupacion: s("ocupacion"), compromiso: s("compromiso"), yaFueMonitor: s("yaFueMonitor"), autoriza: s("autoriza"),
    quiereEmbajador: s("quiereEmbajador"),
    virtual: g("virtual", DIAS), presencial: g("presencial", DIAS), recursos: g("recursos", RECURSOS), herramientas: g("herramientas", HERRAMIENTAS),
  };
}

/** Franjas marcadas en una celda de casillas ("8–10 a. m., 12–2 p. m." → 2 franjas). */
export const franjas = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);
