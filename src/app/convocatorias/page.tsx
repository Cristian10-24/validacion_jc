import { redirect } from "next/navigation";
import ConvocatoriasPanel from "@/components/ConvocatoriasPanel";
import { getCurrentUser } from "@/lib/auth";
import { inicioPorRol, puede } from "@/lib/permisos";

export const metadata = { title: "Convocatorias 2027 · Jóvenes creaTIvos" };
export const dynamic = "force-dynamic";

export default async function ConvocatoriasPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!puede(user.rol, "convocatorias_ver")) redirect(inicioPorRol(user.rol));
  return <ConvocatoriasPanel user={user} puedeRevisar={puede(user.rol, "convocatorias_revisar")} />;
}
