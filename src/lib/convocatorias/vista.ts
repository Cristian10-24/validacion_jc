// Lectura del panel "Convocatorias 2027". Lee convocatorias_* y, SOLO LECTURA, students (validados y activos: los
// estudiantes 2026) y testimonios_participantes (celular). Caché corta en memoria: el panel se refresca cada 30 s.
import type { SessionUser } from "@/lib/auth";
import { puede } from "@/lib/permisos";
import { sedeDe } from "@/lib/sede";
import { FORMULARIOS, faltantes, mapearEncabezados, type CampoSimple, type Formulario } from "./campos";
import { indiceEstudiantes, type EstudianteCruce } from "./cruce";
import { convocatorias } from "./db";
import { hoyColombia } from "./normalizar";
import { armarFilas, partesDia, resumir, type DecisionLeida, type FilaConvocatoria, type InfoEstudiante, type ResumenConvocatorias, type SinDatos } from "./resumen";

const CACHE_MS = 10_000;

type Base = { filas: FilaConvocatoria[]; sinDatos: Record<Formulario, SinDatos>; faltantes: Record<Formulario, CampoSimple[]>; hoy: string; en: number };

declare global {
  var _convocatoriasCache: { base: Promise<Base>; en: number } | undefined;
}

/** Tras guardar respuestas o decisiones: la siguiente lectura recalcula. */
export function invalidarCache() { globalThis._convocatoriasCache = undefined; }

async function cargarBase(): Promise<Base> {
  const { respuestas, decisiones, students, participantes } = await convocatorias();
  const [resp, decs, ests] = await Promise.all([
    respuestas.find({}, { projection: { clave: 1, formulario: 1, autoriza: 1, autorizacion: 1, original: 1, encabezados: 1, recibidaEn: 1 } }).toArray(),
    decisiones.find({}).toArray(),
    // Estudiantes 2026 = validados y activos.
    students.find({ estado: "validado", activo: { $ne: false } }, { projection: { documento: 1, nombre: 1, correo: 1, ciudad: 1, sede: 1, monitorRef: 1 } }).toArray(),
  ]);
  const celulares = await participantes.find({ documento: { $in: ests.map((e) => e.documento) } }, { projection: { documento: 1, celular: 1 } }).toArray();
  const celPorDoc = new Map(celulares.map((p) => [p.documento, p.celular ?? ""]));

  const lista: EstudianteCruce[] = ests.map((e) => ({ id: e._id.toHexString(), documento: e.documento, nombre: e.nombre, correo: e.correo, celular: celPorDoc.get(e.documento) ?? "", ciudad: e.ciudad }));
  const info = new Map<string, InfoEstudiante>(ests.map((e) => [e._id.toHexString(), { nombre: e.nombre, ciudad: e.ciudad, sede: sedeDe(e), monitor: e.monitorRef ?? "" }]));
  const decMap = new Map<string, DecisionLeida>(decs.map((d) => [d.clave, { decision: d.decision, estudianteId: d.estudianteId, por: d.por.nombre, en: d.en.toISOString() }]));

  const hoy = hoyColombia();
  const conDatos = resp.filter((r) => r.autoriza && r.original);
  const filas = armarFilas(conDatos.map((r) => ({ id: r._id.toHexString(), clave: r.clave, formulario: r.formulario, original: r.original! })), indiceEstudiantes(lista), info, decMap, partesDia(hoy));

  // Las guardadas antes de distinguir "sin terminar" cuentan como no autorizadas hasta que se reenvíen.
  const sinDatos = Object.fromEntries(FORMULARIOS.map((f) => {
    const sin = resp.filter((r) => r.formulario === f && !r.autoriza);
    const sinTerminar = sin.filter((r) => r.autorizacion === "sin_respuesta").length;
    return [f, { noAutorizan: sin.length - sinTerminar, sinTerminar }];
  })) as Record<Formulario, SinDatos>;
  // Encabezados de la respuesta más reciente de cada formulario: avisa si el formulario cambió y falta un dato.
  const falt = Object.fromEntries(FORMULARIOS.map((f) => {
    const ult = resp.filter((r) => r.formulario === f).sort((a, b) => +b.recibidaEn - +a.recibidaEn)[0];
    return [f, ult ? faltantes(f, mapearEncabezados(ult.encabezados ?? [])) : []];
  })) as Record<Formulario, CampoSimple[]>;
  return { filas, sinDatos, faltantes: falt, hoy, en: Date.now() };
}

async function base(): Promise<Base> {
  const c = globalThis._convocatoriasCache;
  if (c && Date.now() - c.en < CACHE_MS) return c.base;
  const nueva = cargarBase();
  globalThis._convocatoriasCache = { base: nueva, en: Date.now() };
  nueva.catch(() => invalidarCache());
  return nueva;
}

/** Alcance: coordinación y administración ven todo; un monitor solo las respuestas de sus ciudades. */
export function enAlcance(user: Pick<SessionUser, "rol" | "ciudades">, f: Pick<FilaConvocatoria, "ambito">): boolean {
  return puede(user.rol, "ver_todas_las_ciudades") || (!!f.ambito && user.ciudades.includes(f.ambito));
}

export type PanelConvocatorias = {
  filas: FilaConvocatoria[];
  resumen: ResumenConvocatorias;
  faltantes: Record<Formulario, CampoSimple[]>;
  hoy: string;
  actualizado: string;
};

export async function panelConvocatorias(user: Pick<SessionUser, "rol" | "ciudades">): Promise<PanelConvocatorias> {
  const b = await base();
  const filas = b.filas.filter((f) => enAlcance(user, f));
  return { filas, resumen: resumir(filas, b.hoy, b.sinDatos), faltantes: b.faltantes, hoy: b.hoy, actualizado: new Date(b.en).toISOString() };
}

/** Una fila (en el alcance del usuario), para decidir una posible coincidencia. */
export async function filaConvocatoria(user: Pick<SessionUser, "rol" | "ciudades">, id: string): Promise<FilaConvocatoria | null> {
  invalidarCache();
  const f = (await base()).filas.find((x) => x.id === id);
  return f && enAlcance(user, f) ? f : null;
}
