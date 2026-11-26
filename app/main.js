// Proceso principal de la consola (Electron).
const { app, BrowserWindow, ipcMain, screen, shell, protocol, net, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');

const rutas = require('./lib/rutas');
const log = require('./lib/registro');
const config = require('./lib/config');
const biblioteca = require('./lib/biblioteca');
const metadatos = require('./lib/metadatos');
const ayudante = require('./lib/ayudante');
const sesion = require('./lib/sesion');

const enVentana = process.argv.includes('--ventana');

// Una sola consola abierta a la vez: si la abres otra vez, se trae al frente la que hay.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => volverAlLanzador());
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

protocol.registerSchemesAsPrivileged([
  { scheme: 'consola', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

let principal = null;
let carga = null;

// ---------- Archivos que ve la interfaz: consola://ui/..., consola://cache/..., consola://imagenes/... ----------
function registrarProtocolo() {
  protocol.handle('consola', (req) => {
    const u = new URL(req.url);
    const bases = { ui: rutas.ui, cache: rutas.cache, imagenes: biblioteca.carpetaImagenes() };
    const base = bases[u.hostname];
    if (!base) return new Response('No encontrado', { status: 404 });
    const archivo = path.normalize(path.join(base, decodeURIComponent(u.pathname)));
    if (!archivo.startsWith(path.normalize(base))) return new Response('Prohibido', { status: 403 });
    if (!fs.existsSync(archivo)) return new Response('No encontrado', { status: 404 });
    return net.fetch(pathToFileURL(archivo).toString());
  });
}

// ---------- Ventanas ----------
function pantallaPrincipal() { return screen.getPrimaryDisplay(); }

function crearPrincipal() {
  const cfg = config.obtener();
  const completa = cfg.pantalla.pantallaCompleta && !enVentana;
  const d = pantallaPrincipal().workArea;
  principal = new BrowserWindow({
    width: completa ? d.width : Math.min(1600, d.width), height: completa ? d.height : Math.min(900, d.height),
    fullscreen: completa,
    backgroundColor: '#050607',
    autoHideMenuBar: true,
    show: false,
    title: 'Consola',
    icon: path.join(rutas.ui, 'icono.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  principal.setMenu(null);
  principal.loadURL('consola://ui/index.html');
  principal.once('ready-to-show', () => { principal.show(); principal.focus(); });
  principal.on('closed', () => { principal = null; app.quit(); });
  principal.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') principal.webContents.toggleDevTools();
    if (input.type === 'keyDown' && input.key === 'F11') principal.setFullScreen(!principal.isFullScreen());
  });
}

function crearCarga() {
  const b = pantallaPrincipal().bounds;
  carga = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    show: false, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, focusable: false, hasShadow: false, alwaysOnTop: true,
    backgroundColor: '#000000', title: 'Cargando',
    webPreferences: { preload: path.join(__dirname, 'preload-carga.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  carga.setAlwaysOnTop(true, 'screen-saver');
  carga.setIgnoreMouseEvents(true);
  // Clave del método de detección: esta ventana NO aparece en las capturas de pantalla
  // (Windows 10 2004+). Así el detector ve lo que hay debajo.
  carga.setContentProtection(true);
  carga.loadURL('consola://ui/carga.html');
  carga.on('closed', () => { carga = null; });
}

let reafirmar = null;
function mostrarCarga(datos) {
  return new Promise((resolver) => {
    if (!carga) crearCarga();
    const b = pantallaPrincipal().bounds;
    carga.setBounds(b);
    const enviar = () => {
      carga.webContents.send('carga', { ...datos, mostrar: true });
      carga.showInactive();
      carga.setAlwaysOnTop(true, 'screen-saver');
      clearInterval(reafirmar);
      // GeForce NOW abre ventanas nuevas: nos mantenemos siempre encima
      reafirmar = setInterval(() => { if (carga && carga.isVisible()) { carga.setAlwaysOnTop(true, 'screen-saver'); carga.moveTop(); } }, 1000);
      setTimeout(resolver, 650);
    };
    if (carga.webContents.isLoading()) carga.webContents.once('did-finish-load', enviar); else enviar();
  });
}

function ocultarCarga(mensaje) {
  return new Promise((resolver) => {
    if (!carga || !carga.isVisible()) { resolver(); return; }
    carga.webContents.send('carga', { cerrar: true, mensaje });
    setTimeout(() => {
      clearInterval(reafirmar);
      if (carga) carga.hide();
      resolver();
    }, mensaje ? 3600 : 1000);
  });
}

function hwnd(win) {
  try {
    const b = win.getNativeWindowHandle();
    return b.length >= 8 ? Number(b.readBigUInt64LE(0)) : b.readUInt32LE(0);
  } catch (_) { return 0; }
}

function volverAlLanzador() {
  if (!principal) return;
  const completa = config.obtener().pantalla.pantallaCompleta && !enVentana;
  if (principal.isMinimized()) principal.restore();
  principal.show();
  if (completa) principal.setFullScreen(true);
  principal.setAlwaysOnTop(true);
  principal.focus();
  principal.moveTop();
  setTimeout(() => principal && principal.setAlwaysOnTop(false), 600);
  ayudante.enviar({ cmd: 'frente', hwnd: hwnd(principal) });
}

sesion.ventanas = {
  principal: () => principal,
  carga: () => carga,
  mostrarCarga,
  ocultarCarga,
  ocultarPrincipal: () => principal && principal.hide(),
  volver: volverAlLanzador,
};

// Quita el margen transparente de los logos para que se vean a buen tamaño
function recortarLogo(buf) {
  const img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty()) return buf;
  const { width, height } = img.getSize();
  const px = img.toBitmap();
  let x0 = width; let y0 = height; let x1 = -1; let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (px[(y * width + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return buf;
  const w = x1 - x0 + 1; const h = y1 - y0 + 1;
  if (w * h > width * height * 0.92) return buf;
  return img.crop({ x: x0, y: y0, width: w, height: h }).toPNG();
}

// ---------- Estado que se envía a la interfaz ----------
function estadoInterfaz() {
  const cfg = config.obtener();
  const claves = config.claves();
  return {
    juegos: biblioteca.paraInterfaz(),
    ajustes: {
      sonidos: cfg.sonidos,
      ocultarCursorSegundos: cfg.pantalla.ocultarCursorSegundos,
      pantallaDeCarga: cfg.pantallaDeCarga.activada,
      tiempoMaximo: cfg.pantallaDeCarga.tiempoMaximoSegundos,
      permitirApagarPC: cfg.sistema.permitirApagarPC,
    },
    carpetaAccesos: biblioteca.carpetaAccesos(),
    carpetaImagenes: biblioteca.carpetaImagenes(),
    claves: { steamgriddb: !!claves.steamgriddb, igdb: !!(claves.igdbClientId && claves.igdbClientSecret) },
    detector: ayudante.disponible() ? { ok: true, ...ayudante.capacidades } : { ok: false, motivo: ayudante.motivoNoDisponible },
    avisos: config.avisos.splice(0),
    windows: process.platform === 'win32',
  };
}

function enviarUI(canal, datos) {
  if (principal && !principal.isDestroyed()) principal.webContents.send(canal, datos);
}

let envioPendiente = null;
biblioteca.on('cambio', () => {
  clearTimeout(envioPendiente);
  envioPendiente = setTimeout(() => enviarUI('biblioteca', biblioteca.paraInterfaz()), 150);
});
biblioteca.on('aviso', (texto) => enviarUI('aviso', { texto }));
biblioteca.on('progreso', (p) => enviarUI('progreso', p));
ayudante.on('capacidades', () => enviarUI('detector', estadoInterfaz().detector));

// ---------- Peticiones de la interfaz ----------
function datosCarga(juego) {
  const j = biblioteca.paraInterfaz().find((x) => x.id === juego.id);
  return { nombre: j?.nombre, fondo: j?.imagenes.fondo || j?.imagenes.portada, logo: j?.imagenes.logo };
}

ipcMain.handle('estado', () => estadoInterfaz());

ipcMain.handle('jugar', async (_e, id) => {
  const j = biblioteca.obtener(id);
  if (!j) return { ok: false, motivo: 'Juego no encontrado' };
  biblioteca.marcarJugado(id);
  return sesion.jugar(j, datosCarga(j));
});

ipcMain.handle('favorito', (_e, id) => biblioteca.alternarFavorito(id));

ipcMain.handle('ajuste', (_e, clave, valor) => {
  const mapa = {
    sonidos: 'sonidos.activados',
    pantallaDeCarga: 'pantallaDeCarga.activada',
    tiempoMaximo: 'pantallaDeCarga.tiempoMaximoSegundos',
  };
  if (!mapa[clave]) return false;
  config.guardarAjuste(mapa[clave], valor);
  return true;
});

ipcMain.handle('reescanear', () => biblioteca.escanear());
ipcMain.handle('actualizar', (_e, id) => { if (id) biblioteca.encolar(id, true); else biblioteca.actualizarTodo(); return true; });

ipcMain.handle('candidatos', async (_e, texto) => {
  try { return await metadatos.candidatos(texto, config.obtener().metadatos, config.claves()); } catch (e) { log.aviso('Candidatos:', e.message); return []; }
});

ipcMain.handle('corregir', (_e, id, eleccion) => {
  const j = biblioteca.obtener(id);
  if (!j) return false;
  const limpio = { steamAppId: null, igdbId: null, steamGridDbId: null, soloImagenesLocales: null, buscarComo: null };
  let cambios;
  if (eleccion.tipo === 'candidato') {
    const campo = { steam: 'steamAppId', igdb: 'igdbId', steamgriddb: 'steamGridDbId' }[eleccion.fuente];
    cambios = { ...limpio, [campo]: eleccion.idFuente };
    if (eleccion.fuente === 'steamgriddb' || eleccion.fuente === 'igdb') cambios.buscarComo = eleccion.nombre;
  } else if (eleccion.tipo === 'soloLocales') cambios = { ...limpio, soloImagenesLocales: true };
  else if (eleccion.tipo === 'automatico') cambios = { ...limpio, descripcion: null, genero: null, anio: null };
  else return false;
  config.guardarCorreccion(j.clave, cambios);
  biblioteca.encolar(id, true);
  return true;
});

ipcMain.handle('probarCarga', async (_e, id) => {
  if (sesion.enCurso()) return false;
  const j = biblioteca.obtener(id) || biblioteca.lista()[0];
  if (!j) return false;
  await mostrarCarga({ ...datosCarga(j), estado: 'Así se verá la pantalla de carga' });
  setTimeout(() => ocultarCarga(), 6000);
  return true;
});

ipcMain.handle('probarCaptura', async () => {
  if (sesion.enCurso()) return { ok: false, mensaje: 'Hay un juego en marcha' };
  if (!ayudante.disponible()) return { ok: false, mensaje: `El detector no está disponible: ${ayudante.motivoNoDisponible}` };
  await mostrarCarga({ prueba: true });
  const resultado = await new Promise((resolver) => {
    const fin = setTimeout(() => resolver({ ok: false, mensaje: 'El detector no ha respondido' }), 6000);
    ayudante.once('prueba_captura', (m) => { clearTimeout(fin); resolver(m); });
    setTimeout(() => ayudante.enviar({ cmd: 'probar_captura' }), 800);
  });
  await ocultarCarga();
  log.info('Prueba de captura:', resultado);
  return resultado;
});

ipcMain.handle('abrirCarpeta', (_e, cual) => {
  const mapa = { accesos: biblioteca.carpetaAccesos(), imagenes: biblioteca.carpetaImagenes(), config: path.join(rutas.raiz, 'config'), registros: rutas.registros };
  if (!mapa[cual]) return false;
  fs.mkdirSync(mapa[cual], { recursive: true });
  shell.openPath(mapa[cual]);
  return true;
});

ipcMain.handle('salir', () => { app.quit(); });

ipcMain.handle('apagar', () => {
  if (!config.obtener().sistema.permitirApagarPC) return false;
  log.info('Apagando el PC a petición del usuario');
  if (process.platform === 'win32') {
    spawn('shutdown', ['/s', '/t', '0'], { detached: true, windowsHide: true }).unref();
  }
  app.quit();
  return true;
});

// ---------- Arranque ----------
app.whenReady().then(() => {
  log.info(`Consola arrancando (Electron ${process.versions.electron}, ${process.platform})`);
  config.cargar();
  metadatos.usarFetch((url, op) => net.fetch(url, op));
  biblioteca.recortarLogo = recortarLogo;
  biblioteca.leerLnk = process.platform === 'win32' ? (p) => shell.readShortcutLink(p) : null;
  registrarProtocolo();
  ayudante.configInicial = () => config.obtener().deteccion;
  ayudante.arrancar();
  crearPrincipal();
  crearCarga();
  biblioteca.escanear();
  biblioteca.vigilarCarpeta();
});

app.on('before-quit', () => ayudante.cerrar());
app.on('window-all-closed', () => app.quit());
