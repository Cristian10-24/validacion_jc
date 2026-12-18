// Colecciones del módulo "Convocatorias internas 2027". REGLA: este módulo solo ESCRIBE en colecciones con prefijo
// "convocatorias_". students y testimonios_participantes se leen, nunca se modifican.
import type { Db, ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import type { Formulario } from "./campos";

export const COLECCIONES = {
  respuestas: "convocatorias_respuestas",
  decisiones: "convocatorias_decisiones",
} as const;

/**
 * Copia de una fila de la hoja. Clave de upsert: formulario + marca temporal + correo (en hash, así no queda el correo
 * de quien no autorizó). Si NO autorizó el tratamiento de datos, no se guarda nada de la persona: solo cuenta.
 */
export type RespuestaConvocatoria = {
  _id: ObjectId;
  clave: string;
  formulario: Formulario;
  marcaTemporal: string;
  autoriza: boolean;
  /** "sin_respuesta": el formulario terminó antes de la pregunta de autorización. Falta en las guardadas antes de 2026-12-18. */
  autorizacion?: "si" | "no" | "sin_respuesta";
  /** Fila completa { encabezado: valor }. Solo si autoriza. */
  original?: Record<string, string>;
  /** Encabezados recibidos (sin datos), para avisar si el formulario cambió. */
  encabezados: string[];
  fila: number | null;
  recibidaEn: Date;
  actualizadaEn: Date;
};

/** Decisión manual sobre una "Posible coincidencia" (por respuesta). */
export type DecisionConvocatoria = {
  _id: ObjectId;
  clave: string;               // clave de la respuesta
  decision: "confirmada" | "descartada";
  estudianteId: string;
  por: { usuario: string; nombre: string; rol: string };
  en: Date;
};

declare global {
  var _convocatoriasIndices: Promise<void> | undefined;
}

async function crearIndices(db: Db) {
  await Promise.all([
    db.collection(COLECCIONES.respuestas).createIndex({ clave: 1 }, { unique: true }),
    db.collection(COLECCIONES.respuestas).createIndex({ formulario: 1 }),
    db.collection(COLECCIONES.decisiones).createIndex({ clave: 1 }, { unique: true }),
  ]);
}

export async function convocatorias() {
  const db = await getDb();
  globalThis._convocatoriasIndices ??= crearIndices(db);
  await globalThis._convocatoriasIndices;
  return {
    respuestas: db.collection<RespuestaConvocatoria>(COLECCIONES.respuestas),
    decisiones: db.collection<DecisionConvocatoria>(COLECCIONES.decisiones),
    // Solo lectura (otros módulos):
    students: db.collection<{ _id: ObjectId; documento: string; nombre: string; correo: string; ciudad: string; sede?: string; monitorRef?: string; estado: string; activo?: boolean }>("students"),
    participantes: db.collection<{ _id: ObjectId; documento: string; celular?: string }>("testimonios_participantes"),
  };
}
