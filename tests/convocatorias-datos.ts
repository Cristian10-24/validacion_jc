// Datos FICTICIOS para las pruebas de convocatorias. Encabezados copiados de los formularios reales (sin respuestas reales).
export const ENC_MONITORES = [
  "Marca temporal",
  "1. ¿Tienes 18 años o más, o cumplirás los 18 años antes del 1 de febrero de 2027?",
  "2. ¿Cuántas horas semanales puedes dedicar al rol de monitor/a durante toda la cohorte?",
  "3. ¿Cuentas con disponibilidad todos los martes para participar en la reunión semanal de 4:00 a 6:00 p. m. (Colombia) / 18:00 a 20:00 h (Uruguay)?",
  "4. Nombres y apellidos completos",
  "5. Fecha de nacimiento",
  "6. Correo electrónico",
  "7. Número de celular / WhatsApp",
  "8. ¿En qué ciudad vives?",
  "9. ¿Cuál es tu ocupación actual?",
  ...["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"].map((d) => `10. ¿En qué días y franjas horarias tienes disponibilidad de manera virtual? [${d}]`),
  ...["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"].map((d) => `11. ¿En qué días y franjas horarias tienes disponibilidad de manera presencial? [${d}]`),
  "12. ¿Puedes asumir el compromiso durante toda la cohorte 2027 (1 de marzo al 30 de noviembre del 2027)?",
  "13. ¿Qué compromisos académicos, laborales o de otra índole tienes actualmente o planeas asumir durante 2027?",
  ...["Computador funcional", "Internet estable", "Celular con WhatsApp", "Datos móviles y minutos para llamadas"].map((r) => `15. ¿Con qué recursos contarías para asumir la monitoría? [${r}]`),
  ...["Google Sheets", "Google Drive y documentos digitales", "Correo electrónico", "Zoom"].map((h) => `16. ¿Cuál es tu nivel de conocimiento de las siguientes herramientas? [${h}]`),
  "18. ¿Has sido monitor/a de Jóvenes creaTIvos anteriormente?",
  "19. ¿En qué ciudad y año(s) fuiste monitor/a?",
  "24. ¿Autorizas de manera libre, previa, expresa e informada a la Fundación ROFÉ para recolectar, almacenar, utilizar y tratar tus datos personales?",
];

export const ENC_EMBAJADORES = [
  "Marca temporal", "Nombre completo", "Número de documento", "Correo electrónico", "Ciudad donde vives", "Número de celular / WhatsApp",
  "¿Quieres ser embajador para Jóvenes creaTIvos 2027?",
  "¿Autorizas de manera libre, previa, expresa e informada a la Fundación ROFÉ para recolectar, almacenar, utilizar y tratar tus datos personales?",
];

const SI_AUTORIZO = "Sí, autorizo el tratamiento de mis datos personales.";

export function filaMonitor(p: Partial<{ marca: string; nombre: string; correo: string; celular: string; ciudad: string; nacimiento: string; mayor18: string; autoriza: string; horas: string; martes: string; virtualMartes: string; yaFue: string }> = {}): Record<string, string> {
  const o: Record<string, string> = Object.fromEntries(ENC_MONITORES.map((h) => [h, ""]));
  o["Marca temporal"] = p.marca ?? "17/12/2026 19:13:36";
  o[ENC_MONITORES[1]!] = p.mayor18 ?? "Sí";
  o[ENC_MONITORES[2]!] = p.horas ?? "Entre 20 y 30 horas";
  o[ENC_MONITORES[3]!] = p.martes ?? "Si tengo disponibilidad";
  o["4. Nombres y apellidos completos"] = p.nombre ?? "Ana Pérez";
  o["5. Fecha de nacimiento"] = p.nacimiento ?? "21/02/2000";
  o["6. Correo electrónico"] = p.correo ?? "ana.perez@gmail.com";
  o["7. Número de celular / WhatsApp"] = p.celular ?? "3001112233";
  o["8. ¿En qué ciudad vives?"] = p.ciudad ?? "Cali — Colombia";
  o[ENC_MONITORES[11]!] = p.virtualMartes ?? "12–2 p. m., 4–6 p. m.";
  o["18. ¿Has sido monitor/a de Jóvenes creaTIvos anteriormente?"] = p.yaFue ?? "No";
  o[ENC_MONITORES[ENC_MONITORES.length - 1]!] = p.autoriza ?? SI_AUTORIZO;
  return o;
}

export function filaEmbajador(p: Partial<{ marca: string; nombre: string; documento: string; correo: string; celular: string; ciudad: string; quiere: string; autoriza: string }> = {}): Record<string, string> {
  return {
    "Marca temporal": p.marca ?? "17/12/2026 20:13:54",
    "Nombre completo": p.nombre ?? "Luis Gómez",
    "Número de documento": p.documento ?? "1234567890",
    "Correo electrónico": p.correo ?? "luis.gomez@gmail.com",
    "Ciudad donde vives": p.ciudad ?? "Barranquilla — Colombia",
    "Número de celular / WhatsApp": p.celular ?? "3009998877",
    "¿Quieres ser embajador para Jóvenes creaTIvos 2027?": p.quiere ?? "Sí",
    [ENC_EMBAJADORES[7]!]: p.autoriza ?? SI_AUTORIZO,
  };
}
