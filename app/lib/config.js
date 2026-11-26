// Lee config/config.json, config/claves.json y config/juegos.json.
// Si el archivo del usuario tiene un error, se usan los valores por defecto y se avisa.
const fs = require('fs');
const path = require('path');
const rutas = require('./rutas');
const log = require('./registro');

const POR_DEFECTO = {
  carpetaAccesos: 'accesos',
  carpetaImagenes: 'imagenes',
  pantalla: { pantallaCompleta: true, ocultarCursorSegundos: 3 },
  sonidos: { activados: false, volumen: 0.5 },
  sistema: { permitirApagarPC: true },
  metadatos: { buscarEnInternet: true, idiomaSteam: 'spanish', paisSteam: 'ES', prioridadImagenes: ['local', 'steam', 'steamgriddb', 'igdb'] },
  pantallaDeCarga: { activada: true, tiempoMaximoSegundos: 180, sinDetectorSegundos: 40, volverAlLanzadorAlTerminar: true },
  deteccion: {
    intervaloMs: 700, minimoSegundos: 8, segundosEstables: 4, segundosEstablesSinMovimiento: 12,
    maxSegundosEnSteam: 45, maxSegundosEnAppGFN: 120, maxSegundosSinGFN: 30,
    metodoCaptura: 'mss', usarOCR: true, umbralReferencias: 0.86, guardarCapturasDepuracion: true,
    procesosAppGFN: ['GeForceNOW.exe'], procesosStreamer: ['GeForceNOWStreamer.exe'],
    titulosStreamer: ['on GeForce NOW', 'en GeForce NOW'],
    palabras: {},
  },
};

const avisos = [];

function esObjeto(v) { return v && typeof v === 'object' && !Array.isArray(v); }

function mezclar(base, extra) {
  const r = { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    if (k.startsWith('_')) continue;
    r[k] = esObjeto(v) && esObjeto(base[k]) ? mezclar(base[k], v) : v;
  }
  return r;
}

function leerJSON(archivo, porDefecto) {
  if (!fs.existsSync(archivo)) return porDefecto;
  const texto = fs.readFileSync(archivo, 'utf8').replace(/^﻿/, '');
  try {
    return JSON.parse(texto);
  } catch (e) {
    const nombre = path.basename(archivo);
    const m = /position (\d+)/.exec(e.message);
    let donde = '';
    if (m) donde = ` (cerca de la línea ${texto.slice(0, Number(m[1])).split('\n').length})`;
    const msg = `${nombre} tiene un error de formato${donde}. Se usan los valores por defecto.`;
    avisos.push(msg);
    log.error(msg, e.message);
    return porDefecto;
  }
}

function escribirJSON(archivo, datos) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  const tmp = archivo + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(datos, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, archivo);
}

let actual = null;

function cargar() {
  actual = mezclar(POR_DEFECTO, leerJSON(rutas.config, {}));
  return actual;
}

function obtener() { return actual || cargar(); }

// Cambia un valor (ruta tipo "sonidos.activados") en memoria y en config.json,
// conservando el resto del archivo del usuario tal cual.
function guardarAjuste(ruta, valor) {
  const partes = ruta.split('.');
  const enArchivo = leerJSON(rutas.config, {});
  for (const destino of [enArchivo, obtener()]) {
    let o = destino;
    for (const p of partes.slice(0, -1)) { if (!esObjeto(o[p])) o[p] = {}; o = o[p]; }
    o[partes[partes.length - 1]] = valor;
  }
  escribirJSON(rutas.config, enArchivo);
}

function claves() {
  const c = leerJSON(rutas.claves, {});
  return {
    steamgriddb: String(c.steamgriddb || '').trim(),
    igdbClientId: String(c.igdbClientId || '').trim(),
    igdbClientSecret: String(c.igdbClientSecret || '').trim(),
  };
}

function correcciones() {
  const c = leerJSON(rutas.juegos, {});
  const r = {};
  for (const [k, v] of Object.entries(c)) if (!k.startsWith('_') && esObjeto(v)) r[k] = v;
  return r;
}

function guardarCorreccion(clave, cambios) {
  const c = leerJSON(rutas.juegos, {});
  const previo = esObjeto(c[clave]) ? c[clave] : {};
  const nuevo = { ...previo, ...cambios };
  for (const [k, v] of Object.entries(nuevo)) if (v === null || v === undefined || v === '') delete nuevo[k];
  if (Object.keys(nuevo).length) c[clave] = nuevo; else delete c[clave];
  escribirJSON(rutas.juegos, c);
}

module.exports = { cargar, obtener, guardarAjuste, claves, correcciones, guardarCorreccion, avisos, leerJSON, escribirJSON };
