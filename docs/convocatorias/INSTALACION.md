# Convocatorias internas 2027 · instalación

El módulo lee las respuestas de dos formularios y las cruza con los estudiantes 2026 (students validados y activos).
Usa el **mismo mecanismo que testimonios y encuesta**: un Apps Script dentro de cada hoja envía las filas a la app
(`POST /api/convocatorias/webhook`). La app no entra a Google: **no hay que compartir las hojas con ningún correo** y no
hay cuenta de servicio. El script solo lee la hoja.

Colecciones propias: `convocatorias_respuestas` y `convocatorias_decisiones`. Solo lee `students` y `testimonios_participantes`.

## 1. Vercel: secreto

No hay que crear nada: el webhook acepta el mismo `TESTIMONIOS_WEBHOOK_SECRET` que ya está en Vercel.
(Opcional: si algún día se quiere separar, se crea `CONVOCATORIAS_WEBHOOK_SECRET` y tiene prioridad.)

## 2. Apps Script en cada hoja (dos veces: monitores y embajadores)

1. Abre la hoja de respuestas → Extensiones → Apps Script.
2. Pega TODO el contenido de `docs/convocatorias/apps-script.gs` y guarda.
3. Configuración del proyecto (engranaje) → Propiedades del script → Agregar propiedad:

| Propiedad         | Monitores                                                      | Embajadores                    |
|-------------------|----------------------------------------------------------------|--------------------------------|
| `CONV_URL`        | `https://validacion.tocaunavida.org/api/convocatorias/webhook` | la misma                       |
| `CONV_SECRETO`    | el valor de `TESTIMONIOS_WEBHOOK_SECRET`                       | el mismo                       |
| `CONV_FORMULARIO` | `monitores`                                                    | `embajadores`                  |
| `CONV_HOJA`       | `Respuestas de formulario 1` (nombre exacto de la pestaña)     | `Respuestas de formulario 1`   |

4. Ejecuta `convProbarConexion` (pedirá autorizar el script con tu cuenta): debe decir "Conexión correcta (secreto aceptado)".
5. Activadores (reloj) → Agregar activador:
   - `convAlEnviarFormulario` · De la hoja de cálculo · Al enviar el formulario.
   - `convSincronizar` · Según tiempo · cada 10 minutos (recoge ediciones y envíos que hayan fallado).
6. Ejecuta una vez `convCargaInicial` para subir las respuestas que ya existen. Se puede repetir: la app no duplica.

## Cómo funciona

- Cada fila llega con todas sus columnas `{ encabezado: valor }`; la app ubica cada dato por palabras del encabezado
  (por eso agregar o reordenar preguntas no rompe nada). Si cambian el texto de una pregunta clave, el panel lo avisa.
- Upsert por formulario + marca temporal + correo.
- Quien **no autoriza** el tratamiento de datos: la app no guarda sus respuestas, solo lo cuenta.
- Cruce: documento (embajadores) → correo → celular (con y sin indicativo) → nombre completo + ciudad.
  Documento, correo o celular = "Estudiante 2026"; solo nombre + ciudad = "Posible coincidencia" (coordinación o
  administración la confirma o descarta en el panel); lo demás = "No está en 2026".
- El panel se actualiza al abrirlo y cada 30 s con la pestaña visible (caché de 10 s en el servidor).
