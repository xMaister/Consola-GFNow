// La biblioteca: juegos importados desde la carpeta de accesos directos, con sus
// metadatos e imágenes guardados en datos/ (caché local).
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const rutas = require('./rutas');
const config = require('./config');
const accesos = require('./accesos');
const metadatos = require('./metadatos');
const log = require('./registro');

const TIPOS = ['portada', 'fondo', 'logo', 'cabecera'];
const VERSION_DATOS = 2; // súbelo si cambia lo que se descarga, para refrescar la caché
const NOMBRES_LOCALES = {
  portada: ['portada', 'caratula', 'carátula', 'cover', 'grid', 'poster'],
  fondo: ['fondo', 'hero', 'background', 'wallpaper'],
  logo: ['logo'],
  cabecera: ['cabecera', 'horizontal', 'header', 'banner'],
};
const EXT_IMAGEN = ['.jpg', '.jpeg', '.png', '.webp'];
const EXT_POR_TIPO = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

class Biblioteca extends EventEmitter {
  constructor() {
    super();
    this.datos = config.leerJSON(rutas.biblioteca, { version: 1, juegos: {} });
    if (!this.datos.juegos) this.datos.juegos = {};
    this.cola = [];
    this.trabajando = false;
    this.leerLnk = null;
    this.recortarLogo = null;
    this.vigilante = null;
  }

  guardar() {
    clearTimeout(this._guardado);
    this._guardado = setTimeout(() => {
      try { config.escribirJSON(rutas.biblioteca, this.datos); } catch (e) { log.error('No se pudo guardar la biblioteca', e); }
    }, 300);
  }

  carpetaAccesos() { return rutas.resolver(config.obtener().carpetaAccesos); }
  carpetaImagenes() { return rutas.resolver(config.obtener().carpetaImagenes); }

  // Lee la carpeta de accesos directos y actualiza la lista de juegos
  escanear() {
    const carpeta = this.carpetaAccesos();
    fs.mkdirSync(carpeta, { recursive: true });
    const lista = accesos.listar(carpeta, this.leerLnk);
    try {
      fs.mkdirSync(rutas.registros, { recursive: true });
      fs.writeFileSync(path.join(rutas.registros, 'accesos-analizados.txt'), accesos.informe(lista), 'utf8');
    } catch (_) { /* opcional */ }

    const corr = config.correcciones();
    const vistos = new Set();
    let nuevos = 0;
    for (const a of lista) {
      let id = a.cmsId ? `gfn-${a.cmsId}` : accesos.crearId(a.nombre);
      while (vistos.has(id)) id += '-2';
      vistos.add(id);
      const previo = this.datos.juegos[id];
      if (!previo || previo.ausente) nuevos++;
      const c = corr[a.clave] || {};
      this.datos.juegos[id] = {
        favorito: false, ultimaVez: 0, vecesJugado: 0, meta: {}, imagenes: {}, origenes: {},
        ...previo,
        id,
        clave: a.clave,
        nombreAcceso: a.nombre,
        nombre: c.nombre || a.nombre,
        acceso: a.archivo,
        gfn: { esGFN: a.esGFN, cmsId: a.cmsId, shortName: a.shortName, destino: a.destino, argumentos: a.argumentos },
        ausente: false,
      };
      const j = this.datos.juegos[id];
      const firma = JSON.stringify(c);
      if (!previo || previo.firmaCorreccion !== firma || !previo.metaFecha || previo.versionDatos !== VERSION_DATOS) {
        j.firmaCorreccion = firma;
        this.encolar(id);
      } else {
        this.aplicarLocales(j); // por si has puesto imágenes nuevas en la carpeta
      }
    }
    for (const j of Object.values(this.datos.juegos)) if (!vistos.has(j.id)) j.ausente = true;
    if (nuevos) log.info(`Importados ${nuevos} juego(s) nuevos desde ${carpeta}`);
    this.guardar();
    this.emit('cambio');
    return { total: lista.length, nuevos };
  }

  vigilarCarpeta() {
    const carpeta = this.carpetaAccesos();
    try {
      this.vigilante?.close();
      let espera = null;
      this.vigilante = fs.watch(carpeta, () => {
        clearTimeout(espera);
        espera = setTimeout(() => {
          const r = this.escanear();
          if (r.nuevos) this.emit('aviso', r.nuevos === 1 ? 'Juego nuevo importado' : `${r.nuevos} juegos nuevos importados`);
        }, 1500);
      });
    } catch (e) { log.aviso('No se puede vigilar la carpeta de accesos:', e.message); }
  }

  lista() {
    return Object.values(this.datos.juegos).filter((j) => !j.ausente);
  }

  obtener(id) { return this.datos.juegos[id]; }

  alternarFavorito(id) {
    const j = this.obtener(id);
    if (!j) return null;
    j.favorito = !j.favorito;
    this.guardar();
    this.emit('cambio');
    return j.favorito;
  }

  marcarJugado(id) {
    const j = this.obtener(id);
    if (!j) return;
    j.ultimaVez = Date.now();
    j.vecesJugado = (j.vecesJugado || 0) + 1;
    this.guardar();
    this.emit('cambio');
  }

  // ---------- Metadatos en segundo plano ----------
  encolar(id, forzar = false) {
    if (forzar) { const j = this.obtener(id); if (j) j.origenes = {}; }
    if (!this.cola.includes(id)) this.cola.push(id);
    this.procesar();
  }

  actualizarTodo() {
    for (const j of this.lista()) this.encolar(j.id, true);
  }

  async procesar() {
    if (this.trabajando) return;
    this.trabajando = true;
    try {
      while (this.cola.length) {
        const id = this.cola.shift();
        const j = this.obtener(id);
        if (!j) continue;
        this.emit('progreso', { id, pendientes: this.cola.length });
        try { await this.actualizarJuego(j); } catch (e) { log.error(`Metadatos de ${j.nombre}:`, e); }
        this.guardar();
        this.emit('cambio');
      }
    } finally {
      this.trabajando = false;
      this.emit('progreso', { id: null, pendientes: 0 });
    }
  }

  async actualizarJuego(j) {
    const cfg = config.obtener();
    const corr = config.correcciones()[j.clave] || {};
    j.nombre = corr.nombre || j.nombreAcceso;
    const r = await metadatos.resolver({ nombre: j.nombreAcceso }, corr, cfg.metadatos, config.claves());
    j.meta = {
      descripcion: r.descripcion || '',
      generos: r.generos || [],
      anio: r.anio || null,
      fuente: r.fuente,
      confianza: Number((r.confianza || 0).toFixed(2)),
      steamAppId: r.steamAppId || null,
      igdbId: r.igdbId || null,
      sgdbId: r.sgdbId || null,
      nombreEncontrado: r.nombreEncontrado || null,
      errores: r.errores,
    };
    j.metaFecha = Date.now();
    j.versionDatos = VERSION_DATOS;
    j.firmaCorreccion = JSON.stringify(corr);
    if (r.errores.length) log.aviso(`Avisos con ${j.nombre}:`, r.errores.join(' | '));

    // Descarga de imágenes por orden de prioridad (sin contar 'local', que va aparte)
    const orden = (cfg.metadatos.prioridadImagenes || []).filter((f) => f !== 'local');
    const dir = path.join(rutas.cache, j.id);
    for (const tipo of TIPOS) {
      const urls = [];
      for (const f of orden) urls.push(...(r.porFuente?.[f]?.[tipo] || []));
      if (!urls.length) {
        // sin resultados: si es una corrección "solo locales", borra las descargadas
        if (corr.soloImagenesLocales) { delete j.imagenes[tipo]; delete j.origenes[tipo]; }
        continue;
      }
      if (j.origenes?.[tipo] && urls.includes(j.origenes[tipo]) && j.imagenes[tipo] && fs.existsSync(path.join(rutas.cache, j.imagenes[tipo]))) continue;
      const hecho = await descargarPrimera(urls, dir, tipo, tipo === 'logo' ? this.recortarLogo : null);
      if (hecho) {
        j.imagenes[tipo] = path.relative(rutas.cache, hecho.archivo).split(path.sep).join('/');
        j.origenes[tipo] = hecho.url;
      }
    }
    j.imagenesFecha = Date.now();
    this.aplicarLocales(j);
  }

  // Imágenes que tú pones en imagenes/<nombre del juego>/
  aplicarLocales(j) {
    j.locales = {};
    const base = this.carpetaImagenes();
    if (!fs.existsSync(base)) return;
    const objetivo = new Set([j.clave, j.nombreAcceso, j.nombre].map((n) => metadatos.normalizar(n)));
    let carpeta = null;
    for (const d of fs.readdirSync(base, { withFileTypes: true })) {
      if (d.isDirectory() && objetivo.has(metadatos.normalizar(d.name))) { carpeta = path.join(base, d.name); break; }
    }
    if (!carpeta) return;
    const archivos = fs.readdirSync(carpeta);
    for (const tipo of TIPOS) {
      const f = archivos.find((a) => EXT_IMAGEN.includes(path.extname(a).toLowerCase()) && NOMBRES_LOCALES[tipo].includes(path.basename(a, path.extname(a)).toLowerCase()));
      if (f) {
        const p = path.join(carpeta, f);
        j.locales[tipo] = { ruta: path.relative(base, p).split(path.sep).join('/'), fecha: Math.round(fs.statSync(p).mtimeMs) };
      }
    }
  }

  // Lo que se envía a la interfaz
  paraInterfaz() {
    const cfg = config.obtener();
    const localPrimero = (cfg.metadatos.prioridadImagenes || ['local'])[0] === 'local';
    return this.lista().map((j) => {
      const img = {};
      for (const tipo of TIPOS) {
        const local = j.locales?.[tipo];
        const cache = j.imagenes?.[tipo];
        const urlLocal = local ? `consola://imagenes/${encodeURI(local.ruta)}?v=${local.fecha}` : null;
        const urlCache = cache ? `consola://cache/${encodeURI(cache)}?v=${j.imagenesFecha || 0}` : null;
        img[tipo] = (localPrimero ? urlLocal || urlCache : urlCache || urlLocal) || null;
      }
      return {
        id: j.id,
        nombre: j.nombre,
        clave: j.clave,
        favorito: !!j.favorito,
        ultimaVez: j.ultimaVez || 0,
        vecesJugado: j.vecesJugado || 0,
        descripcion: j.meta?.descripcion || '',
        generos: j.meta?.generos || [],
        anio: j.meta?.anio || null,
        fuente: j.meta?.fuente || 'ninguna',
        confianza: j.meta?.confianza ?? 0,
        steamAppId: j.meta?.steamAppId || null,
        nombreEncontrado: j.meta?.nombreEncontrado || null,
        cargandoDatos: !j.metaFecha || this.cola.includes(j.id),
        esGFN: j.gfn?.esGFN !== false,
        imagenes: img,
      };
    });
  }
}

// recortar: función opcional que quita los bordes transparentes de los logos
async function descargarPrimera(urls, dir, tipo, recortar) {
  for (const url of [...new Set(urls)]) {
    try {
      const r = await metadatos.pedir(url, { timeout: 30000 }, 1);
      if (!r.ok) continue;
      const ct = (r.headers.get('content-type') || '').split(';')[0].trim();
      if (!ct.startsWith('image/')) continue;
      let buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 1024) continue;
      fs.mkdirSync(dir, { recursive: true });
      for (const f of fs.readdirSync(dir)) if (f.startsWith(tipo + '.')) fs.unlinkSync(path.join(dir, f));
      const archivo = path.join(dir, tipo + (EXT_POR_TIPO[ct] || path.extname(new URL(url).pathname) || '.jpg'));
      if (recortar && ct === 'image/png') { try { buf = recortar(buf); } catch (e) { log.aviso('No se pudo recortar el logo:', e.message); } }
      fs.writeFileSync(archivo, buf);
      return { archivo, url };
    } catch (e) {
      log.aviso(`Descarga fallida (${tipo}) ${url.split('?')[0]}:`, e.message);
    }
  }
  return null;
}

module.exports = new Biblioteca();
