import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { exigir, sameOrigin } from "@/lib/auth";
import { convocatorias } from "@/lib/convocatorias/db";
import { filaConvocatoria, invalidarCache } from "@/lib/convocatorias/vista";

// Confirmar o descartar una "Posible coincidencia" (mismo nombre y ciudad que un estudiante 2026), o deshacer la decisión.
// Solo escribe en convocatorias_decisiones.
const Body = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/), decision: z.enum(["confirmada", "descartada", "deshacer"]) }).strict();

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "origen" }, { status: 403 });
  const g = await exigir("convocatorias_revisar");
  if (g.error) return g.error;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "datos_invalidos" }, { status: 400 });

  const fila = await filaConvocatoria(g.user, parsed.data.id);
  if (!fila) return NextResponse.json({ error: "no_existe" }, { status: 404 });
  if (!fila.candidatoId) return NextResponse.json({ error: "sin_posible_coincidencia" }, { status: 409 });

  const { respuestas, decisiones } = await convocatorias();
  const r = await respuestas.findOne({ _id: new ObjectId(parsed.data.id) }, { projection: { clave: 1 } });
  if (!r) return NextResponse.json({ error: "no_existe" }, { status: 404 });

  if (parsed.data.decision === "deshacer") await decisiones.deleteOne({ clave: r.clave });
  else await decisiones.updateOne(
    { clave: r.clave },
    { $set: { decision: parsed.data.decision, estudianteId: fila.candidatoId, por: { usuario: g.user.usuario, nombre: g.user.nombre, rol: g.user.rol }, en: new Date() }, $setOnInsert: { _id: new ObjectId(), clave: r.clave } },
    { upsert: true },
  );
  invalidarCache();
  return NextResponse.json({ ok: true });
}
