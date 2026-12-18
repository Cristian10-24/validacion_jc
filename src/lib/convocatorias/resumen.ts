// Convocatorias internas 2027 · filas del panel, filtros e indicadores. Funciones PURAS (servidor, interfaz y pruebas).
import { alertaCelular, alertaCorreo, alertasNacimiento, duplicados, type Alerta } from "./alertas";
import { DIAS, FORMULARIOS, franjas, HERRAMIENTAS, leerRespuesta, mapearEncabezados, RECURSOS, type DatosRespuesta, type Formulario } from "./campos";
import { aplicarDecision, cruzar, type Decision, type EstadoCruce, type IndiceEstudiantes, type TipoCoincidencia } from "./cruce";
import { diaDeMarca, esSi, leerCiudad, leerFecha, msDeMarca, PAIS_DE_CIUDAD } from "./normalizar";

export type InfoEstudiante = { nombre: string; ciudad: string; sede: string | null; monitor: string };

export type FilaConvocatoria = {
  id: string;
  formulario: Formulario;
  marcaTemporal: string;
  dia: string;              // aaaa-mm-dd
  ms: number;
  nombre: string;
  documento: string;
  correo: string;
  celular: string;
  /** Ciudad que escribió en el formulario. */
  ciudadFormulario: string;
  /** Ciudad y país para agrupar: la de la app si es Estudiante 2026; si no, la del formulario. */
  ciudad: string;
  pais: string;
  /** Ciudad del catálogo que define quién la ve (monitor: solo sus ciudades); null = solo coordinación y administración. */
  ambito: string | null;
  estado: EstadoCruce;
  tipo: TipoCoincidencia | null;
  /** Datos del estudiante 2026 en la app (Estudiante 2026 o Posible coincidencia). */
  estudiante: InfoEstudiante | null;
  /** Estudiante con el mismo nombre y ciudad (posible coincidencia, aunque ya se haya confirmado o descartado). */
  candidatoId: string | null;
  candidato: InfoEstudiante | null;
  decision: { decision: "confirmada" | "descartada"; por: string; en: string } | null;
  alertas: Alerta[];
  datos: DatosRespuesta;
  /** Todas las preguntas y respuestas, en el orden de la hoja. */
  preguntas: [string, string][];
};

export type RespuestaLeida = { id: string; clave: string; formulario: Formulario; original: Record<string, string> };
export type DecisionLeida = Decision & { por: string; en: string };

/** Arma las filas del panel: lectura por encabezado + cruce + decisiones + alertas. */
export function armarFilas(
  respuestas: readonly RespuestaLeida[],
  ix: IndiceEstudiantes,
  info: ReadonlyMap<string, InfoEstudiante>,
  decisiones: ReadonlyMap<string, DecisionLeida>,
  hoy: { y: number; m: number; d: number },
): FilaConvocatoria[] {
  const filas = respuestas.map((r): FilaConvocatoria => {
    const datos = leerRespuesta(r.original, mapearEncabezados(Object.keys(r.original)));
    const cf = leerCiudad(datos.ciudad);
    const dec = decisiones.get(r.clave);
    const crudo = cruzar({ documento: r.formulario === "embajadores" ? datos.documento : "", correo: datos.correo, celular: datos.celular, nombre: datos.nombre, ciudadCatalogo: cf.catalogo }, ix);
    const cruce = aplicarDecision(crudo, dec);
    const candidatoId = crudo.estado === "posible" ? crudo.estudianteId : null;
    const est = cruce.estudianteId ? info.get(cruce.estudianteId) ?? null : null;
    const ciudadApp = cruce.estado === "estudiante_2026" && est ? est.ciudad : null;
    const ciudad = ciudadApp ?? cf.catalogo ?? cf.ciudad;
    const pais = (ciudadApp ? PAIS_DE_CIUDAD[ciudadApp] : "") || cf.pais || (cf.catalogo ? PAIS_DE_CIUDAD[cf.catalogo] ?? "" : "");
    const alertas: Alerta[] = [
      ...(r.formulario === "monitores" ? alertasNacimiento(datos.nacimiento, datos.mayor18, hoy) : []),
      ...alertaCorreo(datos.correo),
      ...alertaCelular(datos.celular, pais),
    ];
    return {
      id: r.id, formulario: r.formulario, marcaTemporal: datos.marcaTemporal, dia: diaDeMarca(datos.marcaTemporal), ms: msDeMarca(datos.marcaTemporal),
      nombre: datos.nombre.replace(/\s+/g, " "), documento: datos.documento, correo: datos.correo, celular: datos.celular,
      ciudadFormulario: cf.texto, ciudad: ciudad || "Sin ciudad", pais: pais || "Sin país", ambito: ciudadApp ?? cf.catalogo,
      estado: cruce.estado, tipo: cruce.tipo, estudiante: est,
      candidatoId, candidato: candidatoId ? info.get(candidatoId) ?? null : null,
      decision: dec && candidatoId === dec.estudianteId ? { decision: dec.decision, por: dec.por, en: dec.en } : null,
      alertas, datos, preguntas: Object.entries(r.original),
    };
  });
  const dup = duplicados(filas);
  const porId = new Map(filas.map((f) => [f.id, f]));
  for (const f of filas) {
    const otros = dup.get(f.id);
    if (otros?.length) f.alertas.push({ tipo: "duplicada", detalle: `Respondió ${otros.length + 1} veces (${otros.map((o) => porId.get(o)?.marcaTemporal).join(", ")})` });
  }
  return filas.sort((a, b) => b.ms - a.ms);
}

/** "aaaa-mm-dd" → { y, m, d }. */
export const partesDia = (dia: string) => { const [y, m, d] = dia.split("-").map(Number); return { y: y!, m: m!, d: d! }; };
export { leerFecha };

// ---------- Filtros (tabla y Excel) ----------

export type Filtros = { formulario?: string; pais?: string; ciudad?: string; estado?: string; desde?: string; hasta?: string; q?: string; alertas?: string };

const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function filtrar(filas: readonly FilaConvocatoria[], f: Filtros): FilaConvocatoria[] {
  const q = fold((f.q ?? "").trim());
  const qDig = q.replace(/\D/g, "");
  return filas.filter((x) =>
    (!f.formulario || x.formulario === f.formulario) &&
    (!f.pais || x.pais === f.pais) &&
    (!f.ciudad || x.ciudad === f.ciudad) &&
    (!f.estado || x.estado === f.estado) &&
    (!f.desde || x.dia >= f.desde) &&
    (!f.hasta || x.dia <= f.hasta) &&
    (f.alertas !== "1" || x.alertas.length > 0) &&
    (!q || fold(`${x.nombre} ${x.correo} ${x.ciudad} ${x.ciudadFormulario} ${x.estudiante?.nombre ?? ""} ${x.estudiante?.monitor ?? ""}`).includes(q)
      || (qDig.length >= 4 && `${x.documento.replace(/\D/g, "")} ${x.celular.replace(/\D/g, "")}`.includes(qDig))));
}

// ---------- Indicadores ----------

export type Conteo = { etiqueta: string; n: number };
export type Indicadores = { total: number; estudiante_2026: number; posible: number; no_2026: number; hoy: number; noAutorizan: number; sinTerminar: number };
/** Respuestas sin datos guardados: no autorizaron, o no terminaron el formulario (no llegaron a la autorización). */
export type SinDatos = { noAutorizan: number; sinTerminar: number };
export type Ubicacion = { pais: string; ciudad: string; monitores: number; monitores2026: number; embajadores: number; embajadores2026: number };
export type TablaDisponibilidad = { franjas: string[]; celdas: Record<string, Record<string, number>>; porDia: Record<string, number> };

export type ResumenConvocatorias = {
  indicadores: Record<Formulario, Indicadores>;
  ubicaciones: Ubicacion[];
  monitores: {
    total: number;
    horas: Conteo[];
    martes: Conteo[];
    compromiso: Conteo[];
    yaFueMonitor: Conteo[];
    recursos: { recurso: string; valores: Conteo[] }[];
    herramientas: { herramienta: string; valores: Conteo[] }[];
    virtual: TablaDisponibilidad;
    presencial: TablaDisponibilidad;
  };
  embajadores: { total: number; quieren: number; noQuieren: number; sinRespuesta: number };
  alertas: Record<string, number>;
};

function contar(valores: readonly string[], orden?: readonly string[]): Conteo[] {
  const m = new Map<string, number>();
  for (const v of valores) { const k = v.trim() || "Sin respuesta"; m.set(k, (m.get(k) ?? 0) + 1); }
  const out = [...m].map(([etiqueta, n]) => ({ etiqueta, n }));
  const pos = (e: string) => { const i = orden?.findIndex((o) => fold(e).startsWith(fold(o))) ?? -1; return i < 0 ? 99 : i; };
  return out.sort((a, b) => pos(a.etiqueta) - pos(b.etiqueta) || (a.etiqueta === "Sin respuesta" ? 1 : b.etiqueta === "Sin respuesta" ? -1 : b.n - a.n));
}

/** Minutos desde medianoche del inicio de una franja ("2–4 p. m." → 840; "10 a. m.–12 m." → 600). Para ordenar. */
export function inicioFranja(f: string): number {
  const t = fold(f).replace(/\s+/g, "");
  const m = /^(\d{1,2})(?::(\d{2}))?(am|pm|m)?[–-](\d{1,2})(?::\d{2})?(am|pm|m)?/.exec(t.replace(/\./g, ""));
  if (!m) return 9999;
  let h = +m[1];
  // Con sufijo propio ("10 a. m.–12 m.") manda ese; si no, el del final ("2–4 p. m."). "12–2 p. m.": 12 ya es mediodía.
  const suf = m[3] ?? m[5] ?? "";
  if (suf === "pm" && h < 12) h += 12;
  return h * 60 + (m[2] ? +m[2] : 0);
}

function tabla(filas: readonly FilaConvocatoria[], modo: "virtual" | "presencial"): TablaDisponibilidad {
  const celdas: Record<string, Record<string, number>> = {};
  const porDia: Record<string, number> = {};
  for (const dia of DIAS) porDia[dia] = 0;
  for (const f of filas) {
    for (const dia of DIAS) {
      const fr = franjas(f.datos[modo][dia] ?? "");
      if (fr.length) porDia[dia]!++;
      for (const x of fr) { celdas[x] ??= {}; celdas[x]![dia] = (celdas[x]![dia] ?? 0) + 1; }
    }
  }
  return { franjas: Object.keys(celdas).sort((a, b) => inicioFranja(a) - inicioFranja(b) || a.localeCompare(b)), celdas, porDia };
}

export function resumir(filas: readonly FilaConvocatoria[], hoy: string, sinDatos: Record<Formulario, SinDatos>): ResumenConvocatorias {
  const indicadores = Object.fromEntries(FORMULARIOS.map((fo) => {
    const de = filas.filter((f) => f.formulario === fo);
    return [fo, {
      total: de.length,
      estudiante_2026: de.filter((f) => f.estado === "estudiante_2026").length,
      posible: de.filter((f) => f.estado === "posible").length,
      no_2026: de.filter((f) => f.estado === "no_2026").length,
      hoy: de.filter((f) => f.dia === hoy).length,
      noAutorizan: sinDatos[fo]?.noAutorizan ?? 0,
      sinTerminar: sinDatos[fo]?.sinTerminar ?? 0,
    }];
  })) as Record<Formulario, Indicadores>;

  const ub = new Map<string, Ubicacion>();
  for (const f of filas) {
    const k = `${f.pais}|${f.ciudad}`;
    const u = ub.get(k) ?? { pais: f.pais, ciudad: f.ciudad, monitores: 0, monitores2026: 0, embajadores: 0, embajadores2026: 0 };
    const es26 = f.estado === "estudiante_2026" ? 1 : 0;
    if (f.formulario === "monitores") { u.monitores++; u.monitores2026 += es26; } else { u.embajadores++; u.embajadores2026 += es26; }
    ub.set(k, u);
  }
  const ubicaciones = [...ub.values()].sort((a, b) => a.pais.localeCompare(b.pais, "es") || (b.monitores + b.embajadores) - (a.monitores + a.embajadores) || a.ciudad.localeCompare(b.ciudad, "es"));

  const mon = filas.filter((f) => f.formulario === "monitores");
  const emb = filas.filter((f) => f.formulario === "embajadores");
  const alertas: Record<string, number> = {};
  for (const f of filas) for (const a of f.alertas) alertas[a.tipo] = (alertas[a.tipo] ?? 0) + 1;

  return {
    indicadores,
    ubicaciones,
    monitores: {
      total: mon.length,
      horas: contar(mon.map((f) => f.datos.horas), ["Menos", "Entre 10", "Entre 20", "Más de 30"]),
      martes: contar(mon.map((f) => f.datos.martes), ["Si", "No"]),
      compromiso: contar(mon.map((f) => f.datos.compromiso), ["Sí", "No"]),
      yaFueMonitor: contar(mon.map((f) => f.datos.yaFueMonitor), ["Sí", "No"]),
      recursos: RECURSOS.map((r) => ({ recurso: r, valores: contar(mon.map((f) => f.datos.recursos[r] ?? ""), ["Sí", "Acceso parcial", "No"]) })),
      herramientas: HERRAMIENTAS.map((h) => ({ herramienta: h, valores: contar(mon.map((f) => f.datos.herramientas[h] ?? ""), ["Avanzado", "Intermedio", "Básico", "Ninguno"]) })),
      virtual: tabla(mon, "virtual"),
      presencial: tabla(mon, "presencial"),
    },
    embajadores: {
      total: emb.length,
      quieren: emb.filter((f) => esSi(f.datos.quiereEmbajador)).length,
      noQuieren: emb.filter((f) => f.datos.quiereEmbajador.trim() && !esSi(f.datos.quiereEmbajador)).length,
      sinRespuesta: emb.filter((f) => !f.datos.quiereEmbajador.trim()).length,
    },
    alertas,
  };
}
