// Semilla de prueba del módulo "Convocatorias 2027": SOLO base local y datos FICTICIOS.
// Borra y vuelve a crear la base indicada (nunca validacion_jc) con estudiantes, usuarios y respuestas de los dos formularios.
//
//   MONGODB_URI=mongodb://127.0.0.1:27099 MONGODB_DB=convocatorias_pruebas npx tsx scripts/convocatorias-semilla-local.ts
//
// Usuarios (clave convocatorias-local-2026): admin-local, coord-local, monitor-cali.
import { ObjectId } from "mongodb";
import { registrarConvocatorias } from "@/lib/convocatorias/registro";
import { closeDb, getDb } from "@/lib/db";
import { assertBaseLocal } from "@/lib/testimonios/barrera";
import { hashClave } from "@/lib/usuarios";
import { filaEmbajador, filaMonitor } from "../tests/convocatorias-datos";

const uri = assertBaseLocal(process.env.MONGODB_URI);
const base = process.env.MONGODB_DB ?? "";
if (!base || base === "validacion_jc") throw new Error("BLOQUEADO: usa una base de prueba, nunca validacion_jc.");

const CLAVE = "convocatorias-local-2026";
// documento, nombre, correo, celular, ciudad, sede, monitor
const EST: [string, string, string, string, string, string, string][] = [
  ["1001", "Valentina Gómez Ríos", "valentina.gomez@gmail.com", "3001112233", "Cali", "", "Laura Monitora"],
  ["1002", "Santiago Rodríguez Peña", "santiago.rodriguez@gmail.com", "3154445566", "Cali", "", "Laura Monitora"],
  ["2001", "Sofía Pérez Salazar", "sofia.perez@gmail.com", "3007778899", "Cartagena", "", "Andrés Monitor"],
  ["2002", "Tomás Jiménez Quintero", "tomas.jimenez@gmail.com", "3109990011", "Barranquilla", "", "Paola Monitora"],
  ["0951112223", "Daniela Mora Vera", "daniela.mora@gmail.com", "0991234567", "Guayaquil", "", "Diego Monitor"],
  ["4001", "Camila Suárez Olivera", "camila.suarez@gmail.com", "099123456", "Uruguay", "Colonia", "Lucía Monitora"],
  ["4003", "Martina Rodríguez Acosta", "martina.ra@gmail.com", "091222333", "Uruguay", "Paysandú", "Lucía Monitora"],
  ["5001", "Ricardo Ortiz Lara", "ricardo.ortiz@gmail.com", "61234567", "Ciudad de Panamá", "", "Ana Monitora"],
  ["3001", "Lucía Fernández Paz", "lucia.fernandez@gmail.com", "3201239876", "Bogotá D.C.", "", "Felipe Monitor"],
];

const HORAS = ["Entre 10 y 20 horas", "Entre 20 y 30 horas", "Más de 30 horas", "Entre 20 y 30 horas"];
const FR = ["8–10 a. m.", "10 a. m.–12 m.", "12–2 p. m.", "2–4 p. m.", "4–6 p. m.", "6–8 p. m."];

async function main() {
  console.log(`Base LOCAL: ${uri} · ${base}`);
  await (await getDb()).dropDatabase();
  await closeDb();
  const db = await getDb();
  const ahora = new Date();
  await db.collection("students").insertMany(EST.map(([documento, nombre, correo, , ciudad, sede, monitorRef]) => ({
    _id: new ObjectId(), documento, ciudad, grupo: ciudad, monitorRef, nombreOriginal: nombre, correoOriginal: correo, nombre, correo, correoNorm: correo,
    estado: "validado", aceptaCorreoPersonal: true, creadoEn: ahora, actualizadoEn: ahora, ...(sede ? { sede } : {}),
  })));
  await db.collection("testimonios_participantes").insertMany(EST.map(([documento, nombre, correo, celular, ciudad]) => ({
    _id: new ObjectId(), documento, nombres: nombre, apellidos: "", nombre, celular: celular.replace(/\D/g, ""), celularClave: null, correo, ciudad, creadoEn: ahora, actualizadoEn: ahora,
  })));
  const passwordHash = await hashClave(CLAVE);
  await db.collection("users").insertMany([
    { usuario: "admin-local", nombre: "Admin Local", rol: "admin", ciudades: [] },
    { usuario: "coord-local", nombre: "Coordinación Local", rol: "coordinador", ciudades: [] },
    { usuario: "monitor-cali", nombre: "Laura Monitora", rol: "monitor", ciudades: ["Cali"] },
  ].map((u) => ({ _id: new ObjectId(), ...u, passwordHash, activo: true, creadoEn: ahora })));

  const hoy = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "numeric" }).format(ahora);
  const m = (i: number, extra: Parameters<typeof filaMonitor>[0]) => {
    const f = filaMonitor({ horas: HORAS[i % 4], martes: i % 5 === 0 ? "No tengo disponibilidad" : "Si tengo disponibilidad", virtualMartes: [FR[i % 6], FR[(i + 2) % 6]].join(", "), yaFue: i % 3 === 0 ? "Sí" : "No", ...extra });
    for (const [k] of Object.entries(f)) {
      if (/manera (virtual|presencial)/.test(k) && !f[k]) f[k] = (i + k.length) % 3 ? [FR[(i + k.length) % 6], FR[(i + 1 + k.length) % 6]].join(", ") : "";
      if (/con qué recursos/i.test(k)) f[k] = (i + k.length) % 7 === 0 ? "Acceso parcial" : (i + k.length) % 11 === 0 ? "No" : "Sí";
      if (/nivel de conocimiento/.test(k)) f[k] = ["Avanzado", "Intermedio", "Básico", "Intermedio"][(i + k.length) % 4]!;
      if (/compromiso durante toda la cohorte/.test(k)) f[k] = i % 6 === 0 ? "No estoy seguro/a" : "Sí, puedo comprometerme durante todo el programa.";
      if (/ocupación/.test(k)) f[k] = ["Estudio", "Estudio y trabajo", "Trabajo"][i % 3]!;
    }
    return f;
  };
  await registrarConvocatorias("monitores", [
    { fila: 2, respuesta: m(0, { nombre: "Valentina Gómez Ríos", correo: "valentina.gomez@gmail.com", ciudad: "Cali — Colombia", marca: "17/12/2026 19:13:36" }) },
    { fila: 3, respuesta: m(1, { nombre: "Tomás Jiménez", correo: "tomas.j@hotmail.com", celular: "+57 310 999 0011", ciudad: "Barranquilla — Colombia", marca: "17/12/2026 19:32:52" }) },
    { fila: 4, respuesta: m(2, { nombre: "Camila Suarez Olivera", correo: "camila.so@gmail.com", celular: "+598 94 000 111", ciudad: "Colonia — Uruguay", marca: "17/12/2026 19:35:22" }) },
    { fila: 5, respuesta: m(3, { nombre: "Gabriel Núñez", correo: "gabriel.nunez@gmial.com", celular: "300123", ciudad: "Medellín — Colombia", nacimiento: "20/11/2026", marca: "17/12/2026 19:41:07" }) },
    { fila: 6, respuesta: m(4, { nombre: "Isabella Castro", correo: "isa.castro@gmail.com", celular: "3157776655", ciudad: "Cali — Colombia", nacimiento: "15/06/2010", marca: "17/12/2026 20:02:51" }) },
    { fila: 7, respuesta: m(5, { nombre: "Ricardo Ortiz Lara", correo: "ricardo.ortiz@gmail.com", celular: "+507 6123 4567", ciudad: "Ciudad de Panamá — Panamá", marca: "17/12/2026 21:17:54" }) },
    { fila: 8, respuesta: m(6, { nombre: "Mateo Herrera", correo: "mateo.h@gmail.com", celular: "3014445566", ciudad: "Bogotá — Colombia", marca: `${hoy} 08:30:59` }) },
    { fila: 9, respuesta: m(7, { nombre: "Isabella Castro", correo: "isa.castro@gmail.com", celular: "3157776655", ciudad: "Cali — Colombia", marca: `${hoy} 10:49:23` }) },
    { fila: 10, respuesta: m(8, { nombre: "Persona Reservada", correo: "reservada@gmail.com", autoriza: "No autorizo el tratamiento de mis datos personales.", marca: `${hoy} 11:00:00` }) },
  ]);
  await registrarConvocatorias("embajadores", [
    { fila: 2, respuesta: filaEmbajador({ nombre: "Daniela Mora Vera", documento: "951112223", correo: "dani.mora@gmail.com", celular: "+593 99 000 1111", ciudad: "Guayaquil — Ecuador", marca: "17/12/2026 19:27:43" }) },
    { fila: 3, respuesta: filaEmbajador({ nombre: "Sofía Pérez Salazar", documento: "999", correo: "sofia.perez@gmail.com", celular: "3000000000", ciudad: "Cartagena — Colombia", marca: "17/12/2026 19:40:21" }) },
    { fila: 4, respuesta: filaEmbajador({ nombre: "Santiago Rodríguez Peña", documento: "888", correo: "santi.rp@gmail.com", celular: "+57 315 444 5566", ciudad: "Cali — Colombia", marca: "17/12/2026 19:51:42" }) },
    { fila: 5, respuesta: filaEmbajador({ nombre: "Lucía Fernández Paz", documento: "777", correo: "luciafp@gmail.com", celular: "3110000000", ciudad: "Bogotá — Colombia", marca: "17/12/2026 20:04:07" }) },
    { fila: 6, respuesta: filaEmbajador({ nombre: "Martín Vega", documento: "8-1060-2235", correo: "martin.vega@gmail.com", celular: "66244851", ciudad: "Ciudad de Panamá — Panamá", marca: "17/12/2026 22:43:35" }) },
    { fila: 7, respuesta: filaEmbajador({ nombre: "Julieta Pintos", documento: "5.123.456-7", correo: "julieta.p@gmail.com", celular: "099 555 666", ciudad: "Paysandú — Uruguay", quiere: "No", marca: `${hoy} 09:15:00` }) },
    { fila: 8, respuesta: filaEmbajador({ nombre: "Andrés Quiroga", documento: "1729150860", correo: "andres.q@gmail.com", celular: "+593 96 759 7622", ciudad: "Quito — Ecuador", marca: `${hoy} 13:34:37` }) },
    { fila: 9, respuesta: filaEmbajador({ nombre: "Kevin Arias", documento: "1149445024", correo: "kevin.arias@gmail.com", ciudad: "Cartagena — Colombia", autoriza: "No autorizo el tratamiento de mis datos personales.", marca: "17/12/2026 20:20:24" }) },
  ]);
  console.log("Semilla lista. Usuarios: admin-local, coord-local, monitor-cali · clave", CLAVE);
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
