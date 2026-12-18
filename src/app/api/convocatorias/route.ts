import { NextResponse } from "next/server";
import { exigir } from "@/lib/auth";
import { panelConvocatorias } from "@/lib/convocatorias/vista";

/** Panel de convocatorias 2027: filas + indicadores. Monitor: solo sus ciudades (validado en el servidor). */
export async function GET() {
  const g = await exigir("convocatorias_ver");
  if (g.error) return g.error;
  return NextResponse.json(await panelConvocatorias(g.user), { headers: { "Cache-Control": "no-store" } });
}
