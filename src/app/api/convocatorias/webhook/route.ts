import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { FORMULARIOS } from "@/lib/convocatorias/campos";
import { registrarConvocatorias } from "@/lib/convocatorias/registro";

// Webhook de las hojas de "Convocatorias internas 2027" (lo llama el Apps Script de cada hoja, que solo LEE la hoja).
// Mismo mecanismo que testimonios y encuesta. Secreto: CONVOCATORIAS_WEBHOOK_SECRET si existe; si no, el mismo
// TESTIMONIOS_WEBHOOK_SECRET (no hace falta crear credenciales nuevas). Cabecera: X-Convocatorias-Secret.
// Sin secreto configurado rechaza todo (503). Upsert: reenviar una fila no la duplica.

const MAX_BYTES = 2 * 1024 * 1024;
const Valor = z.union([z.string().max(5000), z.number(), z.boolean(), z.null()]);
const Item = z.object({ fila: z.number().int().positive().max(1_000_000).nullable().optional(), respuesta: z.record(z.string().max(600), Valor) });
const Body = z.union([
  Item.extend({ formulario: z.enum(FORMULARIOS) }).strict(),
  z.object({ formulario: z.enum(FORMULARIOS), respuestas: z.array(Item).min(1).max(500) }).strict(),
]);

function secretoValido(recibido: string | null, esperado: string): boolean {
  if (!recibido) return false;
  const a = createHash("sha256").update(recibido).digest();
  const b = createHash("sha256").update(esperado).digest();
  return timingSafeEqual(a, b);
}

const secretoConvocatorias = () => process.env.CONVOCATORIAS_WEBHOOK_SECRET || process.env.TESTIMONIOS_WEBHOOK_SECRET;

export async function POST(req: Request) {
  const esperado = secretoConvocatorias();
  if (!esperado || esperado.length < 24) return NextResponse.json({ error: "no_configurado" }, { status: 503 });
  if (!secretoValido(req.headers.get("x-convocatorias-secret"), esperado)) return NextResponse.json({ error: "no_autorizado" }, { status: 401 });

  const largo = Number(req.headers.get("content-length") ?? 0);
  if (largo > MAX_BYTES) return NextResponse.json({ error: "muy_grande" }, { status: 413 });
  const texto = await req.text();
  if (texto.length > MAX_BYTES) return NextResponse.json({ error: "muy_grande" }, { status: 413 });

  let json: unknown;
  try { json = JSON.parse(texto); } catch { return NextResponse.json({ error: "json_invalido" }, { status: 400 }); }
  const parsed = Body.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "datos_invalidos" }, { status: 400 });

  const d = parsed.data;
  const items = "respuestas" in d ? d.respuestas : [{ fila: d.fila, respuesta: d.respuesta }];
  const resultados = await registrarConvocatorias(d.formulario, items.map((i) => ({ respuesta: i.respuesta, fila: i.fila ?? null })));
  const cuenta = (e: string) => resultados.filter((r) => r.estado === e).length;
  return NextResponse.json({
    ok: true, nuevas: cuenta("nueva"), actualizadas: cuenta("actualizada"), sinCambios: cuenta("sin_cambios"), invalidas: cuenta("invalida"),
    resultados: resultados.map((r, i) => ({ fila: items[i]!.fila ?? null, ...r })),
  });
}
