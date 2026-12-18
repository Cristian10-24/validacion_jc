import { NextResponse } from "next/server";
import { exigir } from "@/lib/auth";
import { archivoConvocatorias, excelConvocatorias } from "@/lib/convocatorias/exportar";
import { filtrar } from "@/lib/convocatorias/resumen";
import { panelConvocatorias } from "@/lib/convocatorias/vista";

/** Excel con las respuestas que se ven en la tabla (mismos filtros). Monitor: solo sus ciudades. */
export async function GET(req: Request) {
  const g = await exigir("convocatorias_ver");
  if (g.error) return g.error;
  const sp = new URL(req.url).searchParams;
  const p = (k: string) => (sp.get(k) ?? "").slice(0, 100);
  const panel = await panelConvocatorias(g.user);
  const filas = filtrar(panel.filas, { formulario: p("formulario"), pais: p("pais"), ciudad: p("ciudad"), estado: p("estado"), desde: p("desde"), hasta: p("hasta"), q: p("q"), alertas: p("alertas") });
  const buf = await excelConvocatorias(filas);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${archivoConvocatorias(panel.hoy)}"`,
      "Cache-Control": "no-store",
    },
  });
}
