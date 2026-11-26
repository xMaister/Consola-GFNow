// Interfaz de la consola. Todo se maneja con "capas": inicio, ficha, ajustes,
// corregir, teclado y confirmar. La capa de arriba recibe las acciones del mando.
import { Entrada } from './entrada.js';
import { Sonidos } from './sonidos.js';

const api = window.consola ?? (await import('./demo.js')).crearDemo();

const $ = (id) => document.getElementById(id);
const sonidos = new Sonidos();
const E = { juegos: [], ajustes: {}, detector: null, claves: {}, carpetaAccesos: '', lanzando: false };
const DIRECCIONES = new Set(['arriba', 'abajo', 'izquierda', 'derecha']);
const FUENTES = { steam: 'Steam', igdb: 'IGDB', steamgriddb: 'SteamGridDB', ninguna: 'sin datos' };
const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });

// ---------- Utilidades ----------
function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}

function tono(texto) {
  let h = 0;
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}

function textoMeta(j) {
  return [(j.generos || []).slice(0, 2).join(', '), j.anio].filter(Boolean).join(' · ');
}

function haceCuanto(ms) {
  const dias = Math.round((Date.now() - ms) / 86400000);
  const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
  if (dias < 1) {
    const horas = Math.round((Date.now() - ms) / 3600000);
    return horas < 1 ? 'hace un momento' : rtf.format(-horas, 'hour');
  }
  return dias < 30 ? rtf.format(-dias, 'day') : rtf.format(-Math.round(dias / 30), 'month');
}

function aviso(texto, ms = 4200) {
  if (!texto) return;
  const a = el('div', 'aviso', texto);
  $('avisos').append(a);
  setTimeout(() => { a.classList.add('saliendo'); setTimeout(() => a.remove(), 300); }, ms);
}

// Elemento vecino en una dirección, por posición en pantalla
function vecino(actual, candidatos, dir) {
  if (!actual) return candidatos[0] || null;
  const a = actual.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let mejor = null;
  let md = Infinity;
  for (const c of candidatos) {
    if (c === actual) continue;
    const r = c.getBoundingClientRect();
    const dx = r.left + r.width / 2 - ax;
    const dy = r.top + r.height / 2 - ay;
    const avance = { derecha: dx, izquierda: -dx, abajo: dy, arriba: -dy }[dir];
    if (avance <= 4) continue;
    const lateral = dir === 'derecha' || dir === 'izquierda' ? Math.abs(dy) : Math.abs(dx);
    const d = avance + lateral * 2.5;
    if (d < md) { md = d; mejor = c; }
  }
  return mejor;
}

// ---------- Pila de capas ----------
const pila = [];
const arriba = () => pila[pila.length - 1];

function abrir(capa) {
  pila.push(capa);
  capa.abrir?.();
  pintarAyuda();
}

function cerrar(capa = arriba()) {
  const i = pila.lastIndexOf(capa);
  if (i <= 0) return;
  pila.splice(i, 1);
  capa.cerrar?.();
  arriba().reanudar?.();
  pintarAyuda();
}

// La ayuda de abajo cambia según lo que estés usando: mando, teclado o ratón
const AYUDA_SEGUN = {
  teclado: { A: 'Enter', B: 'Esc', Y: 'F', X: 'Retroceso', '≡': 'M' },
  raton: { A: 'Clic', B: 'Clic derecho', Y: 'F', X: 'Retroceso', '≡': 'M' },
};
let dispositivo = 'mando';

function usarDispositivo(d) {
  if (d === dispositivo) return;
  dispositivo = d;
  document.body.dataset.dispositivo = d;
  pintarAyuda();
}

function pintarAyuda() {
  const c = arriba();
  const nodo = $('ayuda');
  nodo.replaceChildren();
  document.body.classList.toggle('con-capas', pila.length > 1);
  for (const [boton, texto] of c?.ayuda?.() || []) {
    const s = el('span');
    s.append(el('span', 'glifo', AYUDA_SEGUN[dispositivo]?.[boton] ?? boton), document.createTextNode(texto));
    nodo.append(s);
  }
}

// Capa genérica con elementos [data-foco]
class CapaFoco {
  constructor(raiz) { this.raiz = raiz; this.foco = null; }

  elementos() { return [...this.raiz.querySelectorAll('[data-foco]')].filter((e) => e.offsetParent !== null && !e.disabled); }

  enfocar(nodo, sonar = true) {
    if (!nodo || nodo === this.foco) return;
    this.foco?.classList.remove('foco');
    this.foco = nodo;
    nodo.classList.add('foco');
    nodo.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (sonar) sonidos.mover();
  }

  accion(a) {
    if (DIRECCIONES.has(a)) {
      const v = vecino(this.foco, this.elementos(), a);
      if (v) this.enfocar(v); else sonidos.limite();
    } else if (a === 'aceptar' && this.foco) {
      sonidos.aceptar();
      this.activar(this.foco);
    } else if (a === 'atras') {
      sonidos.atras();
      this.atras();
    } else this.otra?.(a);
  }

  atras() { cerrar(this); }
  activar() {}
}

// ---------- Fondo que sigue al juego seleccionado ----------
const capasFondo = [...document.querySelectorAll('.fondo-capa')];
let fondoActivo = 0;
let fondoUrl;
function ponerFondo(url) {
  if (url === fondoUrl) return;
  fondoUrl = url;
  if (!url) { capasFondo.forEach((c) => c.classList.remove('activa')); return; }
  const img = new Image();
  img.onload = () => {
    if (fondoUrl !== url) return;
    const sig = capasFondo[1 - fondoActivo];
    sig.src = url;
    sig.classList.add('activa');
    capasFondo[fondoActivo].classList.remove('activa');
    fondoActivo = 1 - fondoActivo;
  };
  img.src = url;
}

// ---------- Carátula ----------
// tipo: '' (normal), 'grande' o 'apaisada'
function crearTile(j, tipo = '') {
  const b = el('button', `tile${tipo ? ` tile-${tipo}` : ''}`);
  b.dataset.id = j.id;
  b.setAttribute('aria-label', j.nombre);
  const marco = el('div', 'tile-marco');
  const sinImagen = () => {
    const s = el('div', 'tile-sin titulo-espaciado', j.nombre);
    s.style.setProperty('--tono', tono(j.nombre));
    marco.replaceChildren(s);
  };
  const im = j.imagenes || {};
  const src = tipo === 'apaisada' ? im.cabecera || im.fondo || im.portada : im.portada;
  if (src) {
    const img = el('img');
    img.alt = '';
    img.decoding = 'async';
    img.src = src;
    img.onerror = sinImagen;
    marco.append(img);
  } else sinImagen();
  if (j.cargandoDatos && !src) b.classList.add('tile-cargando');
  b.append(marco);
  return b;
}

// ---------- Inicio ----------
const inicio = {
  filas: [],
  f: 0,
  c: 0,
  recordado: null,
  vacioCapa: null,

  ayuda() {
    if (this.vacioCapa) return [['A', 'Elegir'], ['≡', 'Ajustes']];
    return [['A', 'Abrir'], ['Y', 'Favorito'], ['≡', 'Ajustes']];
  },

  pintar() {
    const juegos = E.juegos;
    const vacio = !juegos.length;
    $('vacio').hidden = !vacio;
    $('estantes').hidden = vacio;
    if (vacio) {
      $('vacio-carpeta').textContent = E.carpetaAccesos;
      ponerFondo(null);
      this.vacioCapa = this.vacioCapa || Object.assign(new CapaFoco($('vacio')), {
        activar: (n) => accionGeneral(n.dataset.accion),
        atras: () => {},
      });
      if (!this.vacioCapa.foco || !this.vacioCapa.foco.isConnected) this.vacioCapa.enfocar(this.vacioCapa.elementos()[0], false);
      if (arriba() === this) pintarAyuda();
      return;
    }
    this.vacioCapa = null;

    const recientes = juegos.filter((j) => j.ultimaVez).sort((a, b) => b.ultimaVez - a.ultimaVez).slice(0, 10);
    const favoritos = juegos.filter((j) => j.favorito).sort(porNombre);
    const todos = [...juegos].sort(porNombre);
    const secciones = [
      recientes.length ? { id: 'recientes', titulo: 'Recientes', juegos: recientes, modo: 'pista', tipo: 'grande' } : null,
      { id: 'favoritos', titulo: 'Favoritos', juegos: favoritos, modo: 'pista', tipo: 'apaisada', vacio: 'Pulsa Y sobre un juego para tenerlo aquí.' },
      { id: 'todos', titulo: 'Todos los juegos', juegos: todos, modo: 'rejilla', tipo: '' },
    ].filter(Boolean);

    const cont = $('estantes-contenido');
    cont.replaceChildren();
    const nuevas = [];
    for (const s of secciones) {
      const sec = el('section', 'estante');
      sec.dataset.seccion = s.id;
      sec.append(el('h2', 'estante-titulo', s.titulo));
      if (!s.juegos.length) {
        sec.append(el('p', 'estante-vacio', s.vacio));
        cont.append(sec);
        continue;
      }
      const caja = el('div', s.modo === 'pista' ? 'pista' : 'rejilla');
      const tiles = s.juegos.map((j) => {
        const t = crearTile(j, s.tipo);
        if (s.id === 'todos' && j.favorito) t.append(el('span', 'tile-fav'));
        caja.append(t);
        return t;
      });
      sec.append(caja);
      cont.append(sec);
      if (s.modo === 'pista') nuevas.push({ seccion: s.id, sec, pista: caja, tiles, desplaz: 0 });
      else nuevas.push({ seccion: s.id, sec, rejilla: caja, tiles });
    }
    // La rejilla de "Todos" se parte en líneas según el ancho de la pantalla
    this.filas = [];
    for (const f of nuevas) {
      if (f.pista) { this.filas.push(f); continue; }
      let linea = null;
      for (const t of f.tiles) {
        if (!linea || t.offsetTop !== linea.top) {
          linea = { seccion: f.seccion, sec: f.sec, tiles: [], top: t.offsetTop, primera: !linea };
          this.filas.push(linea);
        }
        linea.tiles.push(t);
      }
    }
    // Recupera el juego que estaba seleccionado
    const r = this.recordado;
    let f = 0;
    let c = 0;
    if (r) {
      const i = this.filas.findIndex((x) => x.seccion === r.seccion && x.tiles.some((t) => t.dataset.id === r.id));
      if (i >= 0) { f = i; c = this.filas[i].tiles.findIndex((t) => t.dataset.id === r.id); } else {
        const j = this.filas.findIndex((x) => x.tiles.some((t) => t.dataset.id === r.id));
        if (j >= 0) { f = j; c = this.filas[j].tiles.findIndex((t) => t.dataset.id === r.id); } else { f = Math.min(r.f, this.filas.length - 1); c = 0; }
      }
    }
    this.mover(f, c, false, true);
    if (arriba() === this) pintarAyuda();
  },

  juegoActual() {
    const t = this.filas[this.f]?.tiles[this.c];
    return t ? E.juegos.find((j) => j.id === t.dataset.id) : null;
  },

  mover(f, c, sonar = true, forzar = false) {
    const fila = this.filas[f];
    if (!fila) return;
    c = Math.max(0, Math.min(c, fila.tiles.length - 1));
    if (!forzar && f === this.f && c === this.c) return;
    document.querySelectorAll('.tile.foco').forEach((t) => t.classList.remove('foco'));
    document.querySelectorAll('.estante.activo').forEach((s) => s.classList.remove('activo'));
    this.f = f;
    this.c = c;
    const tile = fila.tiles[c];
    tile.classList.add('foco');
    fila.sec.classList.add('activo');
    if (sonar) sonidos.mover();

    // Desplazamiento vertical: lo justo para que la fila elegida se vea entera
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const cont = $('estantes-contenido');
    const visible = $('estantes').clientHeight;
    const arribaFila = (fila.pista || fila.primera ? fila.sec.offsetTop : fila.top) - 1.5 * rem;
    const abajoFila = tile.offsetTop + tile.offsetHeight + 4 * rem;
    let y = this.y || 0;
    if (f === 0) y = 0;
    else if (abajoFila - y > visible) y = abajoFila - visible;
    if (arribaFila < y) y = arribaFila;
    this.y = Math.max(0, y);
    cont.style.transform = `translateY(${-this.y}px)`;

    // Desplazamiento horizontal en las filas tipo pista
    if (fila.pista) {
      const margen = 7.5 * rem;
      const izq = tile.offsetLeft + fila.desplaz;
      const ancho = tile.offsetWidth;
      if (c === 0) fila.desplaz = 0;
      else if (izq + ancho > window.innerWidth - margen) fila.desplaz -= izq + ancho - (window.innerWidth - margen);
      else if (izq < margen) fila.desplaz += margen - izq;
      fila.pista.style.transform = `translateX(${fila.desplaz}px)`;
    }

    const j = this.juegoActual();
    this.recordado = { seccion: fila.seccion, id: tile.dataset.id, f };
    this.mostrarDestacado(j);
  },

  mostrarDestacado(j) {
    clearTimeout(this._fondo);
    this._fondo = setTimeout(() => ponerFondo(j?.imagenes.fondo || j?.imagenes.portada || null), 200);
  },

  accion(a) {
    if (this.vacioCapa) {
      if (a === 'menu') { sonidos.aceptar(); abrir(ajustes); return; }
      this.vacioCapa.accion(a);
      return;
    }
    const fila = this.filas[this.f];
    if (!fila) { if (a === 'menu') abrir(ajustes); return; }
    if (a === 'izquierda' || a === 'derecha') {
      const c = this.c + (a === 'derecha' ? 1 : -1);
      if (c < 0 || c >= fila.tiles.length) { sonidos.limite(); return; }
      this.mover(this.f, c);
    } else if (a === 'paginaIzq' || a === 'paginaDer') {
      this.mover(this.f, this.c + (a === 'paginaDer' ? 5 : -5));
    } else if (a === 'arriba' || a === 'abajo') {
      const f = this.f + (a === 'abajo' ? 1 : -1);
      const destino = this.filas[f];
      if (!destino) { sonidos.limite(); return; }
      const actual = fila.tiles[this.c].getBoundingClientRect();
      const cx = actual.left + actual.width / 2;
      let mejor = 0;
      let md = Infinity;
      destino.tiles.forEach((t, i) => {
        const r = t.getBoundingClientRect();
        const d = Math.abs(r.left + r.width / 2 - cx);
        if (d < md) { md = d; mejor = i; }
      });
      this.mover(f, mejor);
    } else if (a === 'aceptar') {
      const j = this.juegoActual();
      if (j) { sonidos.aceptar(); abrirFicha(j); }
    } else if (a === 'favorito') {
      const j = this.juegoActual();
      if (j) alternarFavorito(j);
    } else if (a === 'menu') {
      sonidos.aceptar();
      abrir(ajustes);
    }
  },

  // Ratón
  enfocarElemento(nodo) {
    if (this.vacioCapa) { if (nodo.dataset.foco !== undefined) this.vacioCapa.enfocar(nodo); return; }
    const tile = nodo.closest('.tile');
    if (!tile) return;
    const f = this.filas.findIndex((x) => x.tiles.includes(tile));
    if (f >= 0) this.mover(f, this.filas[f].tiles.indexOf(tile));
  },
  clic(nodo) {
    if (this.vacioCapa) { if (nodo.dataset.foco !== undefined) { this.vacioCapa.enfocar(nodo, false); this.vacioCapa.accion('aceptar'); } return; }
    if (nodo.closest('.tile')) { this.enfocarElemento(nodo); this.accion('aceptar'); }
  },

  abrir() {},
  reanudar() { $('inicio').classList.remove('atras'); this.mostrarDestacado(this.juegoActual()); },
};

async function alternarFavorito(j) {
  sonidos.aceptar();
  const ahora = await api.favorito(j.id);
  aviso(ahora ? `${j.nombre} está en Favoritos` : `${j.nombre} ya no está en Favoritos`, 2600);
}

// ---------- Ficha del juego ----------
const ficha = Object.assign(new CapaFoco($('ficha')), {
  juego: null,
  ayuda: () => [['A', 'Elegir'], ['Y', 'Favorito'], ['B', 'Volver']],

  pintar() {
    const j = this.juego;
    const img = $('ficha-img');
    const fondo = j.imagenes.fondo || j.imagenes.portada;
    if (fondo) { if (img.getAttribute('src') !== fondo) img.src = fondo; img.hidden = false; } else { img.hidden = true; img.removeAttribute('src'); }
    const logo = $('ficha-logo');
    const titulo = $('ficha-titulo');
    titulo.textContent = j.nombre;
    if (j.imagenes.logo) {
      logo.onload = () => { logo.hidden = false; titulo.hidden = true; };
      logo.onerror = () => { logo.hidden = true; titulo.hidden = false; };
      if (logo.getAttribute('src') !== j.imagenes.logo) { logo.hidden = true; titulo.hidden = false; logo.src = j.imagenes.logo; }
    } else { logo.hidden = true; titulo.hidden = false; }
    $('ficha-meta').textContent = textoMeta(j);
    $('ficha-desc').textContent = j.descripcion;
    const fav = $('ficha-fav');
    fav.classList.toggle('activo', j.favorito);
    fav.dataset.etiqueta = j.favorito ? 'Quitar de favoritos' : 'Añadir a favoritos';
    let nota = '';
    if (j.cargandoDatos) nota = 'Buscando carátula y datos…';
    else if (j.fuente === 'ninguna') nota = 'No se han encontrado datos en internet. Puedes corregirlos o poner tus imágenes en la carpeta de imágenes.';
    else if (j.confianza < 0.8) nota = `Datos de ${FUENTES[j.fuente]} para «${j.nombreEncontrado}». Si no es este juego, usa «Corregir datos».`;
    else if (j.ultimaVez) nota = `Jugado por última vez ${haceCuanto(j.ultimaVez)}`;
    $('ficha-nota').textContent = nota;
  },

  abrir() {
    this.pintar();
    $('ficha').hidden = false;
    $('inicio').classList.add('atras');
    this.foco?.classList.remove('foco');
    this.foco = null;
    this.enfocar(this.raiz.querySelector('[data-accion="jugar"]'), false);
  },
  cerrar() { $('ficha').hidden = true; },
  reanudar() { this.pintar(); },

  otra(a) { if (a === 'favorito') alternarFavorito(this.juego); },

  async activar(n) {
    const a = n.dataset.accion;
    if (a === 'jugar') jugar(this.juego);
    else if (a === 'favorito') alternarFavorito(this.juego);
    else if (a === 'corregir') { corregir.juego = this.juego; abrir(corregir); }
  },
});

function abrirFicha(j) { ficha.juego = j; abrir(ficha); }

async function jugar(j) {
  if (E.lanzando) return;
  E.lanzando = true;
  const r = await api.jugar(j.id);
  if (!r?.ok) { E.lanzando = false; aviso(r?.motivo || 'No se ha podido abrir el juego'); }
}

// ---------- Ajustes ----------
const TIEMPOS = [60, 120, 180, 300, 600];
const ajustes = Object.assign(new CapaFoco($('ajustes')), {
  ayuda: () => [['A', 'Elegir'], ['B', 'Cerrar']],

  opciones() {
    const a = E.ajustes;
    const min = Math.round(a.tiempoMaximo / 60);
    const lista = [
      { grupo: 'Consola' },
      { id: 'sonidos', texto: 'Sonidos de navegación', valor: a.sonidos?.activados ? 'Activados' : 'Desactivados', encendido: a.sonidos?.activados },
      { id: 'carga', texto: 'Pantalla de carga', valor: a.pantallaDeCarga ? 'Activada' : 'Desactivada', encendido: a.pantallaDeCarga },
      { id: 'tiempo', texto: 'Tiempo máximo de carga', valor: `${min} ${min === 1 ? 'minuto' : 'minutos'}` },
      { id: 'probar-carga', texto: 'Ver la pantalla de carga' },
      { id: 'probar-captura', texto: 'Comprobar el detector' },
      { grupo: 'Juegos' },
      { id: 'reescanear', texto: 'Buscar juegos nuevos' },
      { id: 'actualizar', texto: 'Actualizar carátulas y datos' },
      { id: 'abrir-accesos', texto: 'Abrir la carpeta de accesos directos' },
      { id: 'abrir-imagenes', texto: 'Abrir la carpeta de imágenes' },
      { id: 'abrir-config', texto: 'Abrir la carpeta de configuración' },
      { grupo: 'Sistema' },
      { id: 'salir', texto: 'Salir al escritorio' },
    ];
    if (a.permitirApagarPC) lista.push({ id: 'apagar', texto: 'Apagar el PC' });
    return lista;
  },

  pintar() {
    const lista = $('ajustes-lista');
    const previo = this.foco?.dataset.id;
    lista.replaceChildren();
    for (const o of this.opciones()) {
      if (o.grupo) { lista.append(el('div', 'lista-grupo', o.grupo)); continue; }
      const b = el('button', 'opcion');
      b.dataset.foco = '';
      b.dataset.id = o.id;
      b.append(el('span', null, o.texto));
      if (o.valor) { const v = el('span', 'opcion-valor', o.valor); if (o.encendido) v.classList.add('encendido'); b.append(v); }
      lista.append(b);
    }
    const d = E.detector;
    const partes = [];
    if (d?.ok) partes.push(`Detector listo${d.ocr ? `, con lectura de texto (${d.idiomaOCR})` : ', sin lectura de texto'}${d.ventanas ? '' : ', sin lectura de ventanas'}.`);
    else partes.push(`Detector no disponible${d?.motivo ? `: ${d.motivo}` : ''}. La pantalla de carga se quitará por tiempo.`);
    const fuentes = ['Steam', E.claves.steamgriddb && 'SteamGridDB', E.claves.igdb && 'IGDB'].filter(Boolean);
    partes.push(`Carátulas y datos de ${fuentes.join(', ').replace(/, ([^,]*)$/, ' y $1')}, más tu carpeta de imágenes.`);
    $('ajustes-estado').textContent = partes.join(' ');
    this.foco = null;
    const nodo = lista.querySelector(`[data-id="${previo}"]`) || lista.querySelector('[data-foco]');
    this.enfocar(nodo, false);
  },

  abrir() { $('ajustes').hidden = false; this.foco = null; this.pintar(); },
  cerrar() { $('ajustes').hidden = true; },
  otra(a) { if (a === 'menu') { sonidos.atras(); cerrar(this); } },

  async activar(n) {
    const id = n.dataset.id;
    const a = E.ajustes;
    if (id === 'sonidos') {
      a.sonidos = { ...a.sonidos, activados: !a.sonidos?.activados };
      sonidos.configurar(a.sonidos);
      await api.ajuste('sonidos', a.sonidos.activados);
      if (a.sonidos.activados) sonidos.aceptar();
      this.pintar();
    } else if (id === 'carga') {
      a.pantallaDeCarga = !a.pantallaDeCarga;
      await api.ajuste('pantallaDeCarga', a.pantallaDeCarga);
      this.pintar();
    } else if (id === 'tiempo') {
      const i = TIEMPOS.indexOf(a.tiempoMaximo);
      a.tiempoMaximo = TIEMPOS[(i + 1) % TIEMPOS.length];
      await api.ajuste('tiempoMaximo', a.tiempoMaximo);
      this.pintar();
    } else if (id === 'probar-carga') {
      const j = inicio.juegoActual();
      if (!(await api.probarCarga(j?.id))) aviso('Necesitas al menos un juego para verla');
    } else if (id === 'probar-captura') {
      aviso('Comprobando… verás unos cuadros de colores un momento', 2500);
      const r = await api.probarCaptura();
      if (r.ok) aviso('Todo bien: el detector ve lo que hay debajo de la pantalla de carga', 6000);
      else if (r.visible) aviso('El detector ve la pantalla de carga. Revisa la versión de Windows (mira el README)', 8000);
      else aviso(r.mensaje || 'No se ha podido comprobar', 6000);
    } else accionGeneral(id);
  },
});

async function accionGeneral(id) {
  if (id === 'reescanear') {
    const r = await api.reescanear();
    aviso(r.nuevos ? `${r.nuevos} ${r.nuevos === 1 ? 'juego nuevo' : 'juegos nuevos'}` : `Sin juegos nuevos (${r.total} en total)`);
  } else if (id === 'actualizar') {
    await api.actualizar(null);
    aviso('Actualizando carátulas y datos de todos los juegos');
  } else if (id === 'abrir-accesos') api.abrirCarpeta('accesos');
  else if (id === 'abrir-imagenes') api.abrirCarpeta('imagenes');
  else if (id === 'abrir-config') api.abrirCarpeta('config');
  else if (id === 'salir') api.salir();
  else if (id === 'apagar') {
    preguntar({
      titulo: '¿Apagar el PC?',
      texto: 'Se cerrarán todas las aplicaciones abiertas, también GeForce NOW.',
      botones: [{ texto: 'Cancelar' }, { texto: 'Apagar', principal: true, accion: () => api.apagar() }],
    });
  }
}

// ---------- Confirmar ----------
const confirmar = Object.assign(new CapaFoco($('confirmar')), {
  ayuda: () => [['A', 'Elegir'], ['B', 'Cancelar']],
  opciones: null,
  abrir() {
    const o = this.opciones;
    $('confirmar-titulo').textContent = o.titulo;
    $('confirmar-texto').textContent = o.texto;
    const caja = $('confirmar-botones');
    caja.replaceChildren();
    o.botones.forEach((b, i) => {
      const n = el('button', `boton${b.principal ? ' boton-principal' : ''}`, b.texto);
      n.dataset.foco = '';
      n.dataset.i = i;
      caja.append(n);
    });
    $('confirmar').hidden = false;
    this.foco = null;
    this.enfocar(caja.firstChild, false); // por seguridad, empieza en "Cancelar"
  },
  cerrar() { $('confirmar').hidden = true; },
  activar(n) {
    const b = this.opciones.botones[Number(n.dataset.i)];
    cerrar(this);
    b.accion?.();
  },
});

function preguntar(opciones) { confirmar.opciones = opciones; abrir(confirmar); }

// ---------- Corregir datos ----------
const corregir = Object.assign(new CapaFoco($('corregir')), {
  juego: null,
  resultados: [],
  ayuda: () => [['A', 'Elegir'], ['B', 'Volver']],

  abrir() {
    const j = this.juego;
    $('corregir-actual').textContent = j.fuente === 'ninguna'
      ? `No hay datos de internet para «${j.nombre}». Elige el juego correcto de la lista o busca con otro nombre.`
      : `Ahora se muestran los datos de ${FUENTES[j.fuente]} para «${j.nombreEncontrado || j.nombre}». Elige el juego correcto de la lista o busca con otro nombre.`;
    $('corregir').hidden = false;
    this.foco = null;
    this.enfocar(this.raiz.querySelector('[data-accion="buscar-otro"]'), false);
    this.buscar(j.nombre);
  },
  cerrar() { $('corregir').hidden = true; },

  async buscar(texto) {
    this.texto = texto;
    $('corregir-busqueda').textContent = `Buscando «${texto}»…`;
    $('corregir-lista').replaceChildren();
    const lista = await api.candidatos(texto);
    if (this.texto !== texto) return;
    this.resultados = lista;
    $('corregir-busqueda').textContent = lista.length ? `Resultados para «${texto}»` : `No hay resultados para «${texto}». Prueba con otro nombre.`;
    const cont = $('corregir-lista');
    lista.slice(0, 12).forEach((r, i) => {
      const b = el('button', 'resultado');
      b.dataset.foco = '';
      b.dataset.i = i;
      if (r.imagen) { const im = el('img'); im.src = r.imagen; im.alt = ''; im.onerror = () => im.replaceWith(el('div', 'resultado-sin')); b.append(im); } else b.append(el('div', 'resultado-sin'));
      b.append(el('span', 'resultado-nombre', r.nombre));
      b.append(el('span', 'resultado-detalle', [FUENTES[r.fuente], r.anio].filter(Boolean).join(', ')));
      cont.append(b);
    });
    if (arriba() === this && lista.length && this.foco?.dataset.accion === 'buscar-otro') this.enfocar(cont.firstChild, false);
  },

  async activar(n) {
    const j = this.juego;
    if (n.dataset.accion === 'buscar-otro') {
      teclado.preparar(this.texto || j.nombre, (t) => this.buscar(t));
      abrir(teclado);
      return;
    }
    let eleccion;
    let texto;
    if (n.dataset.accion === 'solo-locales') { eleccion = { tipo: 'soloLocales' }; texto = 'Se usarán solo tus imágenes'; } else if (n.dataset.accion === 'automatico') { eleccion = { tipo: 'automatico' }; texto = 'Vuelta a la búsqueda automática'; } else {
      const r = this.resultados[Number(n.dataset.i)];
      eleccion = { tipo: 'candidato', fuente: r.fuente, idFuente: r.id, nombre: r.nombre };
      texto = `Datos corregidos: ${r.nombre}`;
    }
    await api.corregir(j.id, eleccion);
    aviso(`${texto}. Descargando imágenes…`);
    cerrar(this);
  },
});

// ---------- Teclado en pantalla ----------
const FILAS_TECLADO = ['1234567890', 'qwertyuiop', 'asdfghjklñ', "zxcvbnm':-"];
const teclado = Object.assign(new CapaFoco($('teclado')), {
  texto: '',
  alBuscar: null,
  ayuda: () => [['A', 'Escribir'], ['X', 'Borrar'], ['B', 'Cancelar']],

  preparar(texto, alBuscar) { this.texto = texto; this.alBuscar = alBuscar; },

  abrir() {
    const cont = $('teclado-teclas');
    if (!cont.childElementCount) {
      for (const fila of FILAS_TECLADO) {
        const f = el('div', 'teclado-fila');
        for (const ch of fila) { const b = el('button', 'tecla', ch); b.dataset.foco = ''; b.dataset.tecla = ch; f.append(b); }
        cont.append(f);
      }
      const f = el('div', 'teclado-fila');
      for (const [id, txt] of [['espacio', 'Espacio'], ['borrar', 'Borrar'], ['vaciar', 'Vaciar'], ['buscar', 'Buscar']]) {
        const b = el('button', `tecla tecla-ancha${id === 'buscar' ? ' tecla-buscar' : ''}`, txt);
        b.dataset.foco = '';
        b.dataset.tecla = id;
        f.append(b);
      }
      cont.append(f);
    }
    this.pintar();
    $('teclado').hidden = false;
    this.foco = null;
    this.enfocar(cont.querySelector('[data-tecla="buscar"]'), false);
  },
  cerrar() { $('teclado').hidden = true; },
  pintar() { $('teclado-texto').textContent = this.texto; },

  escribir(t) {
    if (t === 'espacio') this.texto += ' ';
    else if (t === 'borrar') this.texto = this.texto.slice(0, -1);
    else if (t === 'vaciar') this.texto = '';
    else if (t === 'buscar') { const txt = this.texto.trim(); cerrar(this); if (txt) this.alBuscar?.(txt); return; } else this.texto += t;
    this.pintar();
  },
  activar(n) { this.escribir(n.dataset.tecla); },
  otra(a) { if (a === 'borrar') { sonidos.mover(); this.escribir('borrar'); } },

  tecla(e) {
    if (e.key === 'Enter') { this.escribir('buscar'); return true; }
    if (e.key === 'Backspace') { this.escribir('borrar'); return true; }
    if (e.key === 'Escape') { cerrar(this); return true; }
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey) { this.escribir(e.key); return true; }
    return false;
  },
});

// ---------- Entrada: mando, teclado y ratón ----------
let temporizadorCursor = null;
function ocultarCursor() { document.body.classList.add('sin-cursor'); }

new Entrada((accion) => {
  if (E.lanzando && accion !== 'atras') return;
  arriba()?.accion(accion);
}, {
  alTecla: (e) => (arriba() === teclado ? teclado.tecla(e) : false),
  alDispositivo: (d) => { ocultarCursor(); usarDispositivo(d); },
});

function objetivo(e) { return e.target.closest('[data-foco], .tile'); }

function enfocarConRaton(nodo) {
  const n = nodo?.closest?.('[data-foco], .tile');
  if (!n) return;
  const c = arriba();
  if (c === inicio) inicio.enfocarElemento(n);
  else if (c.raiz?.contains(n)) c.enfocar(n);
}

// Un pequeño temblor del ratón no cuenta: hay que moverlo de verdad
let recorrido = 0;
let ultimoPunto = null;
document.addEventListener('mousemove', (e) => {
  if (ultimoPunto) recorrido += Math.abs(e.screenX - ultimoPunto[0]) + Math.abs(e.screenY - ultimoPunto[1]);
  ultimoPunto = [e.screenX, e.screenY];
  const oculto = document.body.classList.contains('sin-cursor');
  if (oculto && recorrido < 12) return;
  recorrido = 0;
  document.body.classList.remove('sin-cursor');
  usarDispositivo('raton');
  if (oculto) enfocarConRaton(document.elementFromPoint(e.clientX, e.clientY));
  clearTimeout(temporizadorCursor);
  const s = E.ajustes.ocultarCursorSegundos ?? 3;
  if (s > 0) temporizadorCursor = setTimeout(ocultarCursor, s * 1000);
});

document.addEventListener('mouseover', (e) => {
  if (document.body.classList.contains('sin-cursor')) return;
  enfocarConRaton(e.target);
});

// Botón "Volver" visible al usar el ratón, y botón lateral "atrás" del ratón
$('volver').addEventListener('click', (e) => { e.stopPropagation(); arriba()?.accion('atras'); });
document.addEventListener('mouseup', (e) => {
  if (e.button === 3) { e.preventDefault(); usarDispositivo('raton'); arriba()?.accion('atras'); }
});

document.addEventListener('click', (e) => {
  const n = objetivo(e);
  const c = arriba();
  if (!n) {
    // clic fuera de una ventana modal o del panel = cerrar
    if (c !== inicio && (e.target.classList.contains('modal') || e.target.classList.contains('panel-lateral'))) { sonidos.atras(); cerrar(c); }
    return;
  }
  if (E.lanzando) return;
  if (c === inicio) inicio.clic(n);
  else if (c.raiz?.contains(n)) { c.enfocar(n, false); c.accion('aceptar'); }
});

document.querySelector('.barra-icono').addEventListener('click', (e) => {
  e.stopPropagation();
  if (arriba() === inicio) { sonidos.aceptar(); abrir(ajustes); }
});

document.addEventListener('contextmenu', (e) => { e.preventDefault(); arriba()?.accion('atras'); });

let ruedaHasta = 0;
document.addEventListener('wheel', (e) => {
  const ahora = performance.now();
  if (ahora < ruedaHasta) return;
  ruedaHasta = ahora + 140;
  const horizontal = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY);
  const d = horizontal ? e.deltaX || e.deltaY : e.deltaY;
  if (!d) return;
  arriba()?.accion(horizontal ? (d > 0 ? 'derecha' : 'izquierda') : d > 0 ? 'abajo' : 'arriba');
}, { passive: true });

// ---------- Reloj ----------
const formatoHora = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
function reloj() { $('hora').textContent = formatoHora.format(new Date()); }
reloj();
setInterval(reloj, 10000);

// ---------- Datos ----------
function aplicarBiblioteca(juegos) {
  E.juegos = juegos;
  inicio.pintar();
  if (ficha.juego) {
    const j = juegos.find((x) => x.id === ficha.juego.id);
    if (j) { ficha.juego = j; if (pila.includes(ficha)) ficha.pintar(); }
  }
  if (corregir.juego) corregir.juego = juegos.find((x) => x.id === corregir.juego.id) || corregir.juego;
}

api.alBiblioteca(aplicarBiblioteca);
api.alAviso((m) => aviso(m.texto));
api.alDetector((d) => { E.detector = d; if (arriba() === ajustes) ajustes.pintar(); });
api.alProgreso((p) => {
  const n = $('progreso');
  n.hidden = !p.id;
  if (p.id) n.textContent = p.pendientes ? `Buscando carátulas (quedan ${p.pendientes + 1})` : 'Buscando carátulas…';
});
api.alSesion((s) => {
  if (s.estado === 'terminada') {
    E.lanzando = false;
    if (s.mensaje) aviso(s.mensaje, 6000);
  } else if (s.estado === 'jugando') {
    E.lanzando = false;
  }
});

const est = await api.estado();
Object.assign(E, { ajustes: est.ajustes, detector: est.detector, claves: est.claves, carpetaAccesos: est.carpetaAccesos });
sonidos.configurar(est.ajustes.sonidos || {});
abrir(inicio);
aplicarBiblioteca(est.juegos);
for (const a of est.avisos || []) aviso(a, 9000);
window.addEventListener('resize', () => inicio.pintar());
