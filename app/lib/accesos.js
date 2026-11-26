// Analiza los accesos directos de GeForce NOW de la carpeta de accesos.
//
// Un acceso directo de GeForce NOW para Windows es un .lnk que apunta a
//   %LOCALAPPDATA%\NVIDIA Corporation\GeForceNOW\CEF\GeForceNOW.exe
// con argumentos del estilo
//   --url-route="#?cmsId=100932911&launchSource=External&shortName=...&parentGameId="
// El cmsId identifica el juego dentro de GeForce NOW. Para lanzar el juego
// simplemente "abrimos" el acceso directo, igual que si hicieras doble clic:
// no tocamos nada de GeForce NOW.
const fs = require('fs');
const path = require('path');

const EXTENSIONES = new Set(['.lnk', '.url']);

function limpiarNombre(archivo) {
  let n = path.basename(archivo, path.extname(archivo));
  n = n.replace(/\s*[-–—]\s*(acceso directo|shortcut)$/i, '');
  n = n.replace(/\s*[-–—(]?\s*(on|en)\s+geforce\s*now\)?$/i, '');
  n = n.replace(/\s*[-–—]\s*geforce\s*now$/i, '');
  return n.trim() || path.basename(archivo);
}

function crearId(texto) {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[®™©]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'juego';
}

function parametro(texto, nombre) {
  const m = new RegExp(`[?&#]${nombre}=([^&"\\s]*)`, 'i').exec(texto || '');
  return m ? decodeURIComponent(m[1]) : '';
}

function leerUrl(archivo) {
  const texto = fs.readFileSync(archivo, 'utf8');
  const m = /^URL=(.*)$/im.exec(texto);
  return { target: m ? m[1].trim() : '', args: '' };
}

// leerLnk: función que lee un .lnk (en Electron: shell.readShortcutLink)
function analizar(archivo, leerLnk) {
  const ext = path.extname(archivo).toLowerCase();
  let info = { target: '', args: '' };
  let fallo = '';
  try {
    if (ext === '.url') info = leerUrl(archivo);
    else if (leerLnk) info = leerLnk(archivo) || info;
  } catch (e) {
    fallo = e.message;
  }
  const todo = `${info.target || ''} ${info.args || ''}`;
  const archivoNombre = path.basename(archivo, path.extname(archivo));
  return {
    archivo,
    clave: archivoNombre, // clave para config/juegos.json
    nombre: limpiarNombre(archivo),
    destino: info.target || '',
    argumentos: info.args || '',
    esGFN: /geforce\s*now|geforcenow/i.test(todo),
    cmsId: parametro(todo, 'cmsId'),
    shortName: parametro(todo, 'shortName'),
    fallo,
  };
}

function listar(carpeta, leerLnk) {
  if (!fs.existsSync(carpeta)) return [];
  return fs.readdirSync(carpeta)
    .filter((f) => EXTENSIONES.has(path.extname(f).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, 'es'))
    .map((f) => analizar(path.join(carpeta, f), leerLnk));
}

function informe(lista) {
  const lineas = [`Análisis de accesos directos — ${new Date().toLocaleString('es-ES')}`, ''];
  for (const a of lista) {
    lineas.push(`• ${path.basename(a.archivo)}`);
    lineas.push(`    Nombre en la consola: ${a.nombre}`);
    lineas.push(`    Destino:    ${a.destino || '(no se pudo leer)'}`);
    lineas.push(`    Argumentos: ${a.argumentos || '(ninguno)'}`);
    lineas.push(`    ¿Es de GeForce NOW?: ${a.esGFN ? 'sí' : 'NO (se lanzará igualmente)'}`);
    if (a.cmsId) lineas.push(`    Id de juego en GeForce NOW (cmsId): ${a.cmsId}`);
    if (a.shortName) lineas.push(`    shortName: ${a.shortName}`);
    if (a.fallo) lineas.push(`    Error al leerlo: ${a.fallo}`);
    lineas.push('');
  }
  if (!lista.length) lineas.push('No hay accesos directos (.lnk o .url) en la carpeta.');
  return lineas.join('\r\n');
}

module.exports = { listar, analizar, informe, crearId, limpiarNombre };
