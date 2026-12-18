/**
 * Convocatorias internas 2027 · Jóvenes creaTIvos — Apps Script para las hojas de respuestas de
 * "Convocatoria monitores 2027" y "Postulación de Embajadores 2027". El MISMO archivo sirve para las dos hojas:
 * cada hoja tiene su propio proyecto de Apps Script (Extensiones → Apps Script) y su propiedad CONV_FORMULARIO.
 * Guía paso a paso: docs/convocatorias/INSTALACION.md
 *
 * SOLO LEE la hoja: nunca escribe en ella ni cambia el formulario. Envía cada fila como { "encabezado": valor } con
 * TODAS las columnas; la app ubica cada dato por el texto del encabezado (si agregan preguntas no se rompe nada).
 *
 * Propiedades del script (Configuración del proyecto → Propiedades del script):
 *   CONV_URL         https://validacion.tocaunavida.org/api/convocatorias/webhook
 *   CONV_SECRETO     el mismo valor de TESTIMONIOS_WEBHOOK_SECRET en Vercel (o de CONVOCATORIAS_WEBHOOK_SECRET si se crea)
 *   CONV_FORMULARIO  monitores  (en la hoja de monitores)  ·  embajadores  (en la hoja de embajadores)
 *   CONV_HOJA        nombre EXACTO de la pestaña de respuestas (p. ej. Respuestas de formulario 1)
 *
 * Funciones:
 *   convAlEnviarFormulario(e)  → activador "Al enviar el formulario"
 *   convCargaInicial()         → envía TODAS las respuestas existentes (seguro repetirla: la app no duplica)
 *   convSincronizar()          → reenvía todo; programable cada 10 minutos para recoger ediciones o envíos fallidos
 *   convProbarConexion()       → comprueba pestaña, URL y secreto sin enviar respuestas
 */

var CONV_ = (function () {
  var LOTE = 100;
  var INTENTOS = 3;

  function config() {
    var p = PropertiesService.getScriptProperties();
    var c = { url: p.getProperty("CONV_URL"), secreto: p.getProperty("CONV_SECRETO"), formulario: p.getProperty("CONV_FORMULARIO"), hoja: p.getProperty("CONV_HOJA") };
    if (!c.url || !c.secreto || !c.formulario || !c.hoja) throw new Error("Faltan propiedades del script: CONV_URL, CONV_SECRETO, CONV_FORMULARIO y CONV_HOJA.");
    if (c.formulario !== "monitores" && c.formulario !== "embajadores") throw new Error('CONV_FORMULARIO debe ser "monitores" o "embajadores".');
    return c;
  }

  function hoja() {
    var nombre = config().hoja;
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nombre);
    if (!sheet) throw new Error('No existe la pestaña "' + nombre + '". Revisa CONV_HOJA (nombre exacto).');
    return sheet;
  }

  function encabezados(sheet) {
    return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  }

  /** Filas [desde, hasta] como { fila, respuesta: { encabezado: valor } }. Se saltan las filas sin marca temporal. */
  function items(sheet, enc, desde, hasta) {
    var valores = sheet.getRange(desde, 1, hasta - desde + 1, enc.length).getDisplayValues();
    var out = [];
    for (var i = 0; i < valores.length; i++) {
      var obj = {};
      for (var j = 0; j < enc.length; j++) if (enc[j]) obj[String(enc[j]).slice(0, 600)] = String(valores[i][j]).slice(0, 5000);
      if (String(valores[i][0]).trim()) out.push({ fila: desde + i, respuesta: obj });
    }
    return out;
  }

  function enviar(cuerpo) {
    var cfg = config();
    cuerpo.formulario = cfg.formulario;
    var opciones = { method: "post", contentType: "application/json", headers: { "X-Convocatorias-Secret": cfg.secreto }, payload: JSON.stringify(cuerpo), muteHttpExceptions: true };
    for (var i = 0; i < INTENTOS; i++) {
      try {
        var r = UrlFetchApp.fetch(cfg.url, opciones), code = r.getResponseCode();
        if (code === 200) return true;
        if (code === 400 || code === 401 || code === 413) { console.error("Rechazado (" + code + "): " + r.getContentText()); return false; }
        console.warn("Intento " + (i + 1) + " falló con código " + code);
      } catch (err) {
        console.warn("Intento " + (i + 1) + " sin respuesta: " + err);
      }
      Utilities.sleep(1000 * Math.pow(2, i));
    }
    return false;
  }

  function alEnviar(e) {
    if (!e || !e.range) { console.log("Sin datos del envío: esta función la ejecuta el activador, no a mano."); return; }
    var sheet = e.range.getSheet();
    if (sheet.getName() !== config().hoja) return;
    var fila = e.range.getRow(), its = items(sheet, encabezados(sheet), fila, fila);
    if (its.length && !enviar(its[0])) console.error("No se pudo enviar la fila " + fila + ". La recoge convSincronizar.");
  }

  function todo() {
    var sheet = hoja(), enc = encabezados(sheet), ultima = sheet.getLastRow();
    if (ultima < 2) { console.log("No hay respuestas en " + sheet.getName() + "."); return; }
    var enviadas = 0, fallidas = 0;
    for (var desde = 2; desde <= ultima; desde += LOTE) {
      var lote = items(sheet, enc, desde, Math.min(desde + LOTE - 1, ultima));
      if (!lote.length) continue;
      if (enviar({ respuestas: lote })) enviadas += lote.length; else fallidas += lote.length;
    }
    console.log(sheet.getName() + ": " + enviadas + " respuestas enviadas" + (fallidas ? ", " + fallidas + " fallaron (vuelve a ejecutar)." : "."));
  }

  function probar() {
    var cfg = config(), sheet = hoja();
    console.log('Pestaña "' + sheet.getName() + '": ' + (sheet.getLastRow() - 1) + " filas, " + sheet.getLastColumn() + " columnas. Formulario: " + cfg.formulario + ".");
    var r = UrlFetchApp.fetch(cfg.url, { method: "post", contentType: "application/json", headers: { "X-Convocatorias-Secret": cfg.secreto }, payload: "{}", muteHttpExceptions: true });
    var code = r.getResponseCode();
    console.log(code === 400 ? "Conexión correcta (secreto aceptado)." : code === 401 ? "Secreto incorrecto." : code === 503 ? "La app no tiene el secreto configurado." : "Respuesta inesperada: " + code);
  }

  return { alEnviar: alEnviar, todo: todo, probar: probar };
})();

function convAlEnviarFormulario(e) { CONV_.alEnviar(e); }
function convCargaInicial() { CONV_.todo(); }
function convSincronizar() { CONV_.todo(); }
function convProbarConexion() { CONV_.probar(); }
