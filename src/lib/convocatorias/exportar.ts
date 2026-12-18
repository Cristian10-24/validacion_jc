// Excel de las respuestas de convocatorias (lo que se ve en la tabla, con los filtros aplicados).
// Una pestaña por formulario: datos del cruce + todas las preguntas del formulario, en el orden de la hoja.
import ExcelJS from "exceljs";
import { ALERTA_TXT } from "./alertas";
import { FORMULARIO_TXT, FORMULARIOS } from "./campos";
import { ESTADO_TXT, TIPO_TXT } from "./cruce";
import type { FilaConvocatoria } from "./resumen";

const FIJAS = [
  { header: "Estado", width: 22 }, { header: "Coincidencia por", width: 18 }, { header: "Ciudad", width: 20 }, { header: "País", width: 12 },
  { header: "Sede (Uruguay)", width: 14 }, { header: "Monitor en la app", width: 26 }, { header: "Nombre en la app", width: 34 }, { header: "Alertas", width: 50 },
];

export async function excelConvocatorias(filas: readonly FilaConvocatoria[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const fo of FORMULARIOS) {
    const de = filas.filter((f) => f.formulario === fo);
    if (!de.length && filas.length) continue;
    const ws = wb.addWorksheet(FORMULARIO_TXT[fo]);
    // Encabezados de las preguntas: unión en el orden en que aparecen (si el formulario cambió, no se pierde nada).
    const preguntas: string[] = [];
    for (const f of de) for (const [h] of f.preguntas) if (!preguntas.includes(h)) preguntas.push(h);
    ws.columns = [...FIJAS, ...preguntas.map((h) => ({ header: h, width: Math.min(45, Math.max(14, h.length * 0.6)) }))];
    for (const f of de) {
      const resp = new Map(f.preguntas);
      const est = f.estado === "estudiante_2026" ? f.estudiante : null;
      ws.addRow([
        ESTADO_TXT[f.estado], f.tipo ? TIPO_TXT[f.tipo] : "", f.ciudad, f.pais, est?.sede ?? "", est?.monitor ?? "", (est ?? f.candidato)?.nombre ?? "",
        f.alertas.map((a) => `${ALERTA_TXT[a.tipo]}: ${a.detalle}`).join(" · "),
        ...preguntas.map((h) => resp.get(h) ?? ""),
      ]);
    }
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).alignment = { wrapText: true, vertical: "top" };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    // Todo como texto: documentos y celulares conservan ceros y el "+".
    ws.eachRow((row) => row.eachCell((c) => { c.numFmt = "@"; }));
  }
  if (!wb.worksheets.length) wb.addWorksheet("Sin respuestas");
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const archivoConvocatorias = (hoy: string) => `convocatorias_2027_${hoy}.xlsx`;
