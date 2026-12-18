// Registro de respuestas de las convocatorias (las envía el Apps Script de cada hoja al webhook del módulo).
// Solo escribe en convocatorias_respuestas. Upsert por formulario + marca temporal + correo: reenviar no duplica,
// y si la fila cambió en la hoja, se actualiza la copia.
import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import { mapearEncabezados, type Formulario, leerRespuesta } from "./campos";
import { convocatorias } from "./db";
import { esSi, normCorreo } from "./normalizar";
import { invalidarCache } from "./vista";

export type ResultadoRegistro = { estado: "nueva" | "actualizada" | "sin_cambios" } | { estado: "invalida"; motivo: string };

export function claveRespuesta(formulario: Formulario, marcaTemporal: string, correo: string): string {
  return createHash("sha256").update(`${formulario}|${marcaTemporal.trim()}|${normCorreo(correo)}`).digest("hex");
}

const aTexto = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export async function registrarConvocatorias(formulario: Formulario, items: { respuesta: Record<string, unknown>; fila?: number | null }[]): Promise<ResultadoRegistro[]> {
  const { respuestas } = await convocatorias();
  const out: ResultadoRegistro[] = [];
  for (const { respuesta, fila } of items) {
    const encabezados = Object.keys(respuesta);
    const datos = leerRespuesta(respuesta, mapearEncabezados(encabezados));
    if (!datos.marcaTemporal) { out.push({ estado: "invalida", motivo: "Falta la marca temporal" }); continue; }
    const autoriza = esSi(datos.autoriza);
    // Sin respuesta a la autorización = el formulario terminó antes (p. ej. respondió que no tiene 18 años).
    const autorizacion = autoriza ? "si" : datos.autoriza.trim() ? "no" : "sin_respuesta";
    const clave = claveRespuesta(formulario, datos.marcaTemporal, datos.correo);
    const ahora = new Date();
    const set: Record<string, unknown> = { formulario, marcaTemporal: datos.marcaTemporal, autoriza, autorizacion, encabezados, fila: fila ?? null, actualizadaEn: ahora };
    const update = autoriza
      ? { $set: { ...set, original: Object.fromEntries(Object.entries(respuesta).map(([k, v]) => [k, aTexto(v)])) } }
      : { $set: set, $unset: { original: "" as const } }; // si retiró la autorización, se borran sus datos
    const r = await respuestas.updateOne({ clave }, { ...update, $setOnInsert: { _id: new ObjectId(), clave, recibidaEn: ahora } }, { upsert: true });
    out.push({ estado: r.upsertedCount ? "nueva" : r.modifiedCount ? "actualizada" : "sin_cambios" });
  }
  invalidarCache();
  return out;
}
