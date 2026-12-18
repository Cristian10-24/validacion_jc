/**
 * Convocatorias internas 2027 · Jóvenes creaTIvos — Apps Script INDEPENDIENTE (creado en script.google.com).
 *
 * Un solo proyecto para las dos hojas de respuestas: "Convocatoria monitores 2027" y "Postulación de Embajadores 2027".
 * Abre cada hoja por su ID (SpreadsheetApp.openById); no usa la hoja activa. Instalación paso a paso:
 * docs/convocatorias/INSTALACION.md
 *
 * SOLO LEE las hojas: nunca escribe en ellas ni cambia los formularios. Envía cada fila a la app como
 * { "encabezado": valor } con TODAS las columnas; la app ubica cada dato por el texto del encabezado.
 *
 * Propiedades del script (Configuración del proyecto → Propiedades del script):
 *   CONV_URL               https://validacion.tocaunavida.org/api/convocatorias/webhook
 *   CONV_SECRETO           el mismo valor de TESTIMONIOS_WEBHOOK_SECRET en Vercel
 *   CONV_MONITORES_ID      ID de la hoja de monitores    (1KNw_Im2mMrO9g2E26Q6A7vsqjpfY8ruRbGlrrRb4ZSA)
 *   CONV_EMBAJADORES_ID    ID de la hoja de embajadores  (17GSSrjofKpv8IaQZPCSHUCo_P_2o5cyHTEz5Lg_T7Bs)
 *   CONV_MONITORES_HOJA    nombre de la pestaña de respuestas (p. ej. Respuestas de formulario 1)
 *   CONV_EMBAJADORES_HOJA  nombre de la pestaña de respuestas (p. ej. Respuestas de formulario 1)
 * Si el nombre de la pestaña no existe (o se deja vacío), el script busca la pestaña de respuestas del formulario.
 *
 * Funciones (las que se ejecutan a mano):
 *   convProbarConexion()  → comprueba las dos hojas, sus pestañas, la URL y el secreto. No envía respuestas.
 *   convInstalar()        → crea los activadores (uno "al enviar el formulario" por hoja + sincronización cada
 *                           10 minutos). Se puede ejecutar varias veces: no duplica activadores.
 *   convCargaInicial()    → envía TODAS las respuestas existentes de las dos hojas (seguro repetirla: la app no duplica).
 *   convDesinstalar()     → borra los activadores de este proyecto (por si hay que empezar de nuevo).
 * Las llaman los activadores:
 *   convAlEnviarMonitores(e), convAlEnviarEmbajadores(e) → una respuesta nueva de cada hoja.
 *   convSincronizar()     → filas nuevas que no llegaron por el activador + las que fallaron.
 */

var CONV_LOTE = 100;     // filas por envío
var CONV_INTENTOS = 3;   // reintentos por envío

/** Los dos formularios. "formulario" es como lo recibe la app; cada uno tiene su función de activador. */
var CONV_FORMULARIOS = [
  { formulario: "monitores", titulo: "Monitores 2027", propId: "CONV_MONITORES_ID", propHoja: "CONV_MONITORES_HOJA", activador: "convAlEnviarMonitores" },
  { formulario: "embajadores", titulo: "Embajadores 2027", propId: "CONV_EMBAJADORES_ID", propHoja: "CONV_EMBAJADORES_HOJA", activador: "convAlEnviarEmbajadores" },
];

function convConfig_() {
  var p = PropertiesService.getScriptProperties();
  var url = p.getProperty("CONV_URL"), secreto = p.getProperty("CONV_SECRETO");
  var faltan = ["CONV_URL", "CONV_SECRETO", "CONV_MONITORES_ID", "CONV_EMBAJADORES_ID"].filter(function (k) { return !p.getProperty(k); });
  if (faltan.length) throw new Error("Faltan propiedades del script: " + faltan.join(", ") + ".");
  return { url: url, secreto: secreto };
}

/** Datos de un formulario ("monitores" o "embajadores"). */
function convFormulario_(formulario) {
  for (var i = 0; i < CONV_FORMULARIOS.length; i++) if (CONV_FORMULARIOS[i].formulario === formulario) return CONV_FORMULARIOS[i];
  throw new Error('Formulario desconocido: "' + formulario + '".');
}

function convIdHoja_(f) {
  var id = String(PropertiesService.getScriptProperties().getProperty(f.propId) || "").trim();
  if (!id) throw new Error("Falta la propiedad " + f.propId + ".");
  return id;
}

/** Primera línea del encabezado, sin tildes, mayúsculas ni signos. */
function convNormalizar_(texto) {
  return String(texto).split(/\r?\n/)[0].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Pestaña de respuestas de un formulario. Primero por el nombre de la propiedad; si no existe, la pestaña vinculada
 * al formulario (getFormUrl) o, si no, la única cuya columna A dice "Marca temporal". Si hay varias, se detiene.
 */
function convHoja_(f) {
  var libro = SpreadsheetApp.openById(convIdHoja_(f));
  var nombre = String(PropertiesService.getScriptProperties().getProperty(f.propHoja) || "").trim();
  var porNombre = nombre ? libro.getSheetByName(nombre) : null;
  if (porNombre) return porNombre;

  var hojas = libro.getSheets();
  var conFormulario = hojas.filter(function (h) { try { return !!h.getFormUrl(); } catch (err) { return false; } });
  var conMarca = hojas.filter(function (h) {
    return h.getLastColumn() > 0 && convNormalizar_(h.getRange(1, 1).getDisplayValue()) === "marca temporal";
  });
  var candidatas = conFormulario.length ? conFormulario : conMarca;
  if (candidatas.length !== 1) {
    throw new Error("No encuentro la pestaña de respuestas de " + f.titulo + (nombre ? ' (no existe "' + nombre + '")' : "")
      + ". Pestañas del archivo: " + hojas.map(function (h) { return '"' + h.getName() + '"'; }).join(", ")
      + ". Escribe el nombre exacto en " + f.propHoja + ".");
  }
  if (nombre) console.warn('No existe la pestaña "' + nombre + '" en ' + f.titulo + '; uso "' + candidatas[0].getName() + '". Corrige ' + f.propHoja + ".");
  return candidatas[0];
}

/** Encabezados de la fila 1 (texto visible). */
function convEncabezados_(sheet) {
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
}

/** Filas [desde, hasta] como { fila, respuesta: { encabezado: valor } }, leyendo la hoja una sola vez. Se saltan las filas sin marca temporal. */
function convItems_(sheet, enc, desde, hasta) {
  var valores = sheet.getRange(desde, 1, hasta - desde + 1, enc.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < valores.length; i++) {
    if (!String(valores[i][0]).trim()) continue;
    var obj = {};
    for (var j = 0; j < enc.length; j++) if (String(enc[j]).trim()) obj[String(enc[j]).slice(0, 600)] = String(valores[i][j]).slice(0, 5000);
    out.push({ fila: desde + i, respuesta: obj });
  }
  return out;
}

/** POST con reintentos (espera 1 s, 2 s, 4 s). Devuelve true si la app respondió 200. No reintenta un 400/401/413. */
function convEnviar_(formulario, cuerpo) {
  var cfg = convConfig_();
  cuerpo.formulario = formulario;
  var opciones = {
    method: "post",
    contentType: "application/json",
    headers: { "X-Convocatorias-Secret": cfg.secreto },
    payload: JSON.stringify(cuerpo),
    muteHttpExceptions: true,
  };
  for (var i = 0; i < CONV_INTENTOS; i++) {
    try {
      var r = UrlFetchApp.fetch(cfg.url, opciones);
      var code = r.getResponseCode();
      if (code === 200) {
        var d = JSON.parse(r.getContentText());
        if (d.invalidas) console.warn(formulario + ": " + d.invalidas + " respuesta(s) inválida(s): " + JSON.stringify(d.resultados.filter(function (x) { return x.estado === "invalida"; })));
        return true;
      }
      if (code === 400 || code === 401 || code === 413) { console.error(formulario + ": rechazado (" + code + "): " + r.getContentText()); return false; }
      console.warn(formulario + ": intento " + (i + 1) + " falló con código " + code);
    } catch (err) {
      console.warn(formulario + ": intento " + (i + 1) + " sin respuesta: " + err);
    }
    Utilities.sleep(1000 * Math.pow(2, i));
  }
  return false;
}

// ---------- Estado: última fila enviada y cola de filas que fallaron (por formulario) ----------

function convConLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(PropertiesService.getScriptProperties()); } finally { lock.releaseLock(); }
}

function convEncolar_(formulario, filas) {
  if (!filas.length) return;
  convConLock_(function (p) {
    var clave = "CONV_PENDIENTES_" + formulario;
    var cola = JSON.parse(p.getProperty(clave) || "[]");
    filas.forEach(function (f) { if (cola.indexOf(f) < 0) cola.push(f); });
    p.setProperty(clave, JSON.stringify(cola));
  });
}

/** Saca la cola completa (la deja vacía). */
function convTomarCola_(formulario) {
  return convConLock_(function (p) {
    var clave = "CONV_PENDIENTES_" + formulario;
    var cola = JSON.parse(p.getProperty(clave) || "[]");
    p.setProperty(clave, "[]");
    return cola;
  });
}

/** Sube la marca de "última fila enviada" (nunca la baja). */
function convMarcarHasta_(formulario, fila) {
  convConLock_(function (p) {
    var clave = "CONV_ULTIMA_FILA_" + formulario;
    if (fila > Number(p.getProperty(clave) || 1)) p.setProperty(clave, String(fila));
  });
}

/** Envía las filas [desde, hasta] por lotes. Las que fallan van a la cola. Devuelve cuántas se enviaron. */
function convEnviarRango_(f, sheet, enc, desde, hasta) {
  var enviadas = 0, fallidas = [];
  for (var d = desde; d <= hasta; d += CONV_LOTE) {
    var lote = convItems_(sheet, enc, d, Math.min(d + CONV_LOTE - 1, hasta));
    if (!lote.length) continue;
    if (convEnviar_(f.formulario, { respuestas: lote })) enviadas += lote.length;
    else fallidas = fallidas.concat(lote.map(function (it) { return it.fila; }));
  }
  convEncolar_(f.formulario, fallidas);
  return { enviadas: enviadas, fallidas: fallidas.length };
}

// ---------- Activadores ----------

/**
 * Una respuesta nueva. El formulario lo dice la función que llamó el activador (cada hoja tiene la suya); además se
 * comprueba que la respuesta venga de esa hoja, por si alguien cambió un ID.
 */
function convAlEnviar_(formulario, e) {
  if (!e || !e.range) { console.log("Sin datos del envío: esta función la ejecuta el activador, no a mano."); return; }
  var f = convFormulario_(formulario), sheet = e.range.getSheet();
  var origen = sheet.getParent().getId();
  if (origen !== convIdHoja_(f)) { console.error("Envío de otra hoja (" + origen + ") en el activador de " + f.titulo + ": se ignora. Ejecuta convInstalar."); return; }
  var esperada = convHoja_(f);
  if (sheet.getName() !== esperada.getName()) { console.log('Envío de la pestaña "' + sheet.getName() + '": se ignora (solo ' + esperada.getName() + ")."); return; }
  var fila = e.range.getRow();
  var items = convItems_(sheet, convEncabezados_(sheet), fila, fila);
  if (!items.length) return;
  // No mueve la marca de "última fila enviada": si el activador de una fila anterior no corrió, convSincronizar la
  // recoge igual (esta fila llegará dos veces; la app no duplica).
  if (!convEnviar_(f.formulario, items[0])) convEncolar_(f.formulario, [fila]);
}

function convAlEnviarMonitores(e) { convAlEnviar_("monitores", e); }
function convAlEnviarEmbajadores(e) { convAlEnviar_("embajadores", e); }

/** Cada 10 minutos: reenvía la cola de cada hoja y las filas nuevas posteriores a la última enviada. */
function convSincronizar() {
  CONV_FORMULARIOS.forEach(function (f) {
    try {
      var sheet = convHoja_(f), enc = convEncabezados_(sheet), ultima = sheet.getLastRow();
      var cola = convTomarCola_(f.formulario), fallidas = [];
      for (var i = 0; i < cola.length; i += CONV_LOTE) {
        var filas = cola.slice(i, i + CONV_LOTE), lote = [];
        filas.forEach(function (n) { if (n <= ultima) lote = lote.concat(convItems_(sheet, enc, n, n)); });
        if (lote.length && !convEnviar_(f.formulario, { respuestas: lote })) fallidas = fallidas.concat(filas);
      }
      convEncolar_(f.formulario, fallidas);

      var desde = Number(PropertiesService.getScriptProperties().getProperty("CONV_ULTIMA_FILA_" + f.formulario) || 1) + 1;
      var r = desde <= ultima ? convEnviarRango_(f, sheet, enc, desde, ultima) : { enviadas: 0, fallidas: 0 };
      if (desde <= ultima) convMarcarHasta_(f.formulario, ultima);
      if (cola.length || r.enviadas || r.fallidas) console.log(f.titulo + ": " + (cola.length - fallidas.length) + " pendientes reenviadas, " + r.enviadas + " nuevas, " + (fallidas.length + r.fallidas) + " siguen pendientes.");
    } catch (err) {
      console.error(f.titulo + ": " + err.message);
    }
  });
}

/**
 * Crea los activadores que falten: "al enviar el formulario" de cada hoja y la sincronización cada 10 minutos.
 * No duplica: si ya existe un activador igual, lo deja. Si el de una hoja apunta a otro archivo (cambió el ID), lo rehace.
 */
function convInstalar() {
  convConfig_();
  var existentes = ScriptApp.getProjectTriggers(), creados = [], ok = [];
  CONV_FORMULARIOS.forEach(function (f) {
    var id = convIdHoja_(f);
    convHoja_(f); // falla aquí, con un mensaje claro, si la hoja no abre o no tiene pestaña de respuestas
    var mismos = existentes.filter(function (t) { return t.getHandlerFunction() === f.activador; });
    var bueno = mismos.filter(function (t) { return t.getEventType() === ScriptApp.EventType.ON_FORM_SUBMIT && t.getTriggerSourceId() === id; });
    mismos.forEach(function (t) { if (bueno.indexOf(t) !== 0) ScriptApp.deleteTrigger(t); }); // sobrantes o de otro archivo
    if (bueno.length) ok.push(f.titulo + " (al enviar)");
    else { ScriptApp.newTrigger(f.activador).forSpreadsheet(id).onFormSubmit().create(); creados.push(f.titulo + " (al enviar)"); }
  });
  var sync = existentes.filter(function (t) { return t.getHandlerFunction() === "convSincronizar"; });
  sync.slice(1).forEach(function (t) { ScriptApp.deleteTrigger(t); });
  if (sync.length) ok.push("sincronización cada 10 minutos");
  else { ScriptApp.newTrigger("convSincronizar").timeBased().everyMinutes(10).create(); creados.push("sincronización cada 10 minutos"); }
  console.log("Activadores creados: " + (creados.join(", ") || "ninguno") + ". Ya existían: " + (ok.join(", ") || "ninguno") + ".");
}

/** Borra los activadores de este proyecto (solo los de convocatorias). */
function convDesinstalar() {
  var nombres = ["convAlEnviarMonitores", "convAlEnviarEmbajadores", "convSincronizar"], n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) { if (nombres.indexOf(t.getHandlerFunction()) >= 0) { ScriptApp.deleteTrigger(t); n++; } });
  console.log(n + " activador(es) borrados.");
}

// ---------- Carga inicial y prueba ----------

/** Envía todas las respuestas existentes de las dos hojas. Se puede repetir: la app no duplica. */
function convCargaInicial() {
  CONV_FORMULARIOS.forEach(function (f) {
    var sheet = convHoja_(f), ultima = sheet.getLastRow();
    if (ultima < 2) { console.log(f.titulo + ": no hay respuestas en " + sheet.getName() + "."); return; }
    var r = convEnviarRango_(f, sheet, convEncabezados_(sheet), 2, ultima);
    convMarcarHasta_(f.formulario, ultima);
    console.log(f.titulo + " (" + sheet.getName() + "): " + r.enviadas + " respuestas enviadas" + (r.fallidas ? ", " + r.fallidas + " quedaron pendientes (las reenvía convSincronizar)." : "."));
  });
}

/** Comprueba las dos hojas, sus pestañas, la URL y el secreto. No envía respuestas (la app responde 400 a un cuerpo vacío). */
function convProbarConexion() {
  var cfg = convConfig_();
  CONV_FORMULARIOS.forEach(function (f) {
    var sheet = convHoja_(f);
    console.log(f.titulo + ': archivo "' + sheet.getParent().getName() + '", pestaña "' + sheet.getName() + '": '
      + Math.max(0, sheet.getLastRow() - 1) + " filas de respuestas, " + sheet.getLastColumn() + " columnas.");
  });
  var r = UrlFetchApp.fetch(cfg.url, { method: "post", contentType: "application/json", headers: { "X-Convocatorias-Secret": cfg.secreto }, payload: "{}", muteHttpExceptions: true });
  var code = r.getResponseCode();
  console.log(code === 400 ? "Conexión correcta (secreto aceptado)." : code === 401 ? "Secreto incorrecto." : code === 503 ? "La app no tiene el secreto configurado." : "Respuesta inesperada: " + code);
}
