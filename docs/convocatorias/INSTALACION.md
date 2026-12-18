# Convocatorias internas 2027 · instalación

El módulo lee las respuestas de dos formularios y las cruza con los estudiantes 2026 (students validados y activos).
Usa el **mismo mecanismo que testimonios y encuesta**: un Apps Script envía las filas a la app
(`POST /api/convocatorias/webhook`). La app no entra a Google: **no hay que compartir las hojas con ningún correo** y no
hay cuenta de servicio. El script solo lee las hojas: nunca escribe en ellas ni cambia los formularios.

Es **un solo proyecto independiente** (creado en script.google.com) para las dos hojas. Abre cada hoja por su ID, así que
no importa cuántas cuentas de Google haya abiertas en el navegador.

Colecciones propias: `convocatorias_respuestas` y `convocatorias_decisiones`. Solo lee `students` y `testimonios_participantes`.

## 1. Vercel: secreto

No hay que crear nada: el webhook acepta el mismo `TESTIMONIOS_WEBHOOK_SECRET` que ya está en Vercel.
(Opcional: si algún día se quiere separar, se crea `CONVOCATORIAS_WEBHOOK_SECRET` y tiene prioridad.)

## 2. Crear el proyecto en script.google.com

1. Abre una ventana de incógnito (o un perfil del navegador) con **una sola** cuenta de Google: la que puede abrir las
   dos hojas de respuestas. Así Apps Script no se confunde de cuenta.
2. Entra a https://script.google.com → **Proyecto nuevo**. Ponle un nombre, p. ej. `Convocatorias 2027 → app`.
3. Borra lo que haya en `Código.gs` y pega **todo** el contenido de [`apps-script.gs`](apps-script.gs). Guarda (Ctrl + S).

## 3. Propiedades del script

Configuración del proyecto (engranaje, a la izquierda) → **Propiedades del script** → Agregar propiedad:

| Propiedad               | Valor                                                          |
|-------------------------|----------------------------------------------------------------|
| `CONV_URL`              | `https://validacion.tocaunavida.org/api/convocatorias/webhook` |
| `CONV_SECRETO`          | el valor de `TESTIMONIOS_WEBHOOK_SECRET` (Vercel)              |
| `CONV_MONITORES_ID`     | `1KNw_Im2mMrO9g2E26Q6A7vsqjpfY8ruRbGlrrRb4ZSA`                 |
| `CONV_EMBAJADORES_ID`   | `17GSSrjofKpv8IaQZPCSHUCo_P_2o5cyHTEz5Lg_T7Bs`                 |
| `CONV_MONITORES_HOJA`   | `Respuestas de formulario 1`                                   |
| `CONV_EMBAJADORES_HOJA` | `Respuestas de formulario 1`                                   |

El ID es la parte de la URL de la hoja entre `/d/` y `/edit`. Si la pestaña cambia de nombre, el script busca sola la
pestaña de respuestas del formulario y avisa en el registro para que corrijas la propiedad.

## 4. Probar la conexión

En la barra de arriba elige **`convProbarConexion`** → **Ejecutar**.

- La primera vez Google pide permisos: "Ver y administrar hojas de cálculo", "Conectarse a un servicio externo" y
  "Permitir que esta aplicación se ejecute cuando no estés presente" (por los activadores). Acéptalos con la misma cuenta.
  Si aparece "Google no verificó esta app": Configuración avanzada → Ir a … (no seguro). Es tu propio script.
- El registro debe mostrar las dos hojas con su pestaña y número de filas, y al final **"Conexión correcta (secreto aceptado)"**.
  - "Secreto incorrecto": `CONV_SECRETO` no coincide con Vercel.
  - "No se encontró el archivo" o error de permisos: la cuenta no puede abrir esa hoja, o el ID está mal.

## 5. Activadores (por código)

Elige **`convInstalar`** → Ejecutar. Crea:

- "Al enviar el formulario" de la hoja de monitores → `convAlEnviarMonitores`
- "Al enviar el formulario" de la hoja de embajadores → `convAlEnviarEmbajadores`
- Cada 10 minutos → `convSincronizar` (recoge filas que no llegaron por el activador y las que fallaron)

Se puede ejecutar varias veces: no duplica activadores (si cambia un ID, rehace ese activador). Para verlos: reloj de
la izquierda (**Activadores**). `convDesinstalar` los borra todos si hay que empezar de nuevo.

## 6. Carga de las respuestas que ya existen

Ejecuta **una vez** `convCargaInicial`: envía todas las respuestas de las dos hojas. Se puede repetir: la app no duplica.
Después abre "Convocatorias 2027" en la app y revisa los totales.

## Si algo falla

- **Ejecuciones** (icono de lista a la izquierda) muestra cada corrida de los activadores con su registro.
- Las filas que no se pudieron enviar quedan en `CONV_PENDIENTES_monitores` / `CONV_PENDIENTES_embajadores`
  (propiedades del script) y las reenvía `convSincronizar`. `CONV_ULTIMA_FILA_*` es la última fila que ya se revisó.
- Los activadores corren con la cuenta que ejecutó `convInstalar`. Si esa cuenta pierde acceso a una hoja, dejan de
  llegar respuestas de esa hoja: ejecuta `convProbarConexion` para ver cuál.

## Cómo funciona en la app

- Cada fila llega con todas sus columnas `{ encabezado: valor }`; la app ubica cada dato por palabras del encabezado
  (por eso agregar o reordenar preguntas no rompe nada). Si cambian el texto de una pregunta clave, el panel lo avisa.
- Upsert por formulario + marca temporal + correo.
- Quien **no autoriza** el tratamiento de datos: la app no guarda sus respuestas, solo lo cuenta.
- Cruce: documento (embajadores) → correo → celular (con y sin indicativo) → nombre completo + ciudad.
  Documento, correo o celular = "Estudiante 2026"; solo nombre + ciudad = "Posible coincidencia" (coordinación o
  administración la confirma o descarta en el panel); lo demás = "No está en 2026".
- El panel se actualiza al abrirlo y cada 30 s con la pestaña visible (caché de 10 s en el servidor).
