// Búsqueda de metadatos e imágenes de los juegos.
//
// Fuentes (todas comprobadas en noviembre de 2026):
//  • Tienda de Steam (sin clave):
//      - store.steampowered.com/api/storesearch  → buscar por nombre y sacar el appid
//      - api.steampowered.com/IStoreBrowseService/GetItems → imágenes oficiales
//        (carátula vertical, "hero", etc.; las rutas llevan un código que cambia)
//      - store.steampowered.com/api/appdetails → descripción, géneros y fecha en español
//      - logo: .../steam/apps/<appid>/logo.png
//  • SteamGridDB (clave gratuita): carátulas, heroes y logos hechos por la comunidad.
//  • IGDB (credenciales de Twitch): metadatos de cualquier juego, también no-Steam.
const log = require('./registro');

const CDN = 'https://shared.akamai.steamstatic.com/store_item_assets/';
const SGDB = 'https://www.steamgriddb.com/api/v2';

let hacerFetch = (...a) => fetch(...a);
function usarFetch(f) { hacerFetch = f; }

async function pedir(url, opciones = {}, intentos = 2) {
  for (let i = 0; i <= intentos; i++) {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), opciones.timeout || 15000);
    try {
      const r = await hacerFetch(url, { ...opciones, signal: control.signal });
      if (r.status === 429 && i < intentos) { await esperar(2500 * (i + 1)); continue; }
      return r;
    } catch (e) {
      if (i === intentos) throw e;
      await esperar(800 * (i + 1));
    } finally {
      clearTimeout(reloj);
    }
  }
  throw new Error('sin respuesta');
}

async function pedirJSON(url, opciones) {
  const r = await pedir(url, opciones);
  if (!r.ok) throw new Error(`HTTP ${r.status} en ${url.split('?')[0]}`);
  return r.json();
}

const esperar = (ms) => new Promise((res) => setTimeout(res, ms));

// ---------- Comparar nombres ----------
const ROMANOS = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
const RELLENO = new Set(['edition', 'edicion', 'goty', 'deluxe', 'standard', 'definitive', 'complete', 'digital', 'the', 'el', 'la', 'of', 'year', 'game']);
const SOSPECHOSO = /\b(soundtrack|ost|dlc|season pass|pase de temporada|demo|artbook|upgrade|bundle|pack|expansion|expansión|playtest|dedicated server|sdk|tool)\b/i;

function normalizar(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[®™©]/g, '').replace(/['’‘`´]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()
    .split(/\s+/).map((w) => ROMANOS[w] || w).join(' ');
}

function similitud(buscado, encontrado) {
  const a = normalizar(buscado);
  const b = normalizar(encontrado);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ta = new Set(a.split(' ').filter((w) => !RELLENO.has(w)));
  const tb = new Set(b.split(' ').filter((w) => !RELLENO.has(w)));
  if (ta.size && tb.size && [...ta].every((w) => tb.has(w)) && [...tb].every((w) => ta.has(w))) return 0.95;
  const comun = [...ta].filter((w) => tb.has(w)).length;
  let s = comun / Math.max(1, new Set([...ta, ...tb]).size);
  if (b.startsWith(a) || a.startsWith(b)) s = Math.max(s, 0.55 + 0.4 * (Math.min(a.length, b.length) / Math.max(a.length, b.length)));
  if (SOSPECHOSO.test(encontrado) && !SOSPECHOSO.test(buscado)) s -= 0.4;
  return Math.max(0, Math.min(1, s));
}

function limpiarHTML(t) {
  return String(t || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

// ---------- Steam ----------
async function buscarSteam(termino, op) {
  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(termino)}&l=${op.idiomaSteam}&cc=${op.paisSteam}`;
  const j = await pedirJSON(url);
  return (j.items || []).filter((i) => i.type === 'app').map((i) => ({
    fuente: 'steam', id: i.id, nombre: i.name, imagen: i.tiny_image, puntuacion: similitud(termino, i.name),
  }));
}

async function detallesSteam(appid, op) {
  const r = { steamAppId: Number(appid), urls: { portada: [], fondo: [], logo: [], cabecera: [] } };
  const legado = (f) => `${CDN}steam/apps/${appid}/${f}`;

  // Imágenes oficiales (rutas actuales con código)
  try {
    const entrada = { ids: [{ appid: Number(appid) }], context: { language: op.idiomaSteam, country_code: op.paisSteam }, data_request: { include_assets: true, include_basic_info: true, include_release: true } };
    const j = await pedirJSON(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(entrada))}`);
    const it = j?.response?.store_items?.[0];
    if (it && it.success === 1) {
      r.nombre = it.name;
      r.descripcion = limpiarHTML(it.basic_info?.short_description);
      const fecha = it.release?.original_release_date || it.release?.steam_release_date;
      if (fecha) r.anio = new Date(fecha * 1000).getUTCFullYear();
      const a = it.assets || {};
      const fmt = (f) => (f && a.asset_url_format ? CDN + a.asset_url_format.replace('${FILENAME}', f) : null);
      r.urls.portada.push(fmt(a.library_capsule_2x), fmt(a.library_capsule));
      r.urls.fondo.push(fmt(a.library_hero_2x), fmt(a.library_hero));
      r.urls.cabecera.push(fmt(a.header_2x), fmt(a.header));
    }
  } catch (e) { log.aviso(`Steam GetItems ${appid}:`, e.message); }

  // Descripción, géneros y fecha en el idioma elegido
  try {
    const j = await pedirJSON(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=${op.idiomaSteam}&cc=${op.paisSteam}`);
    const d = j?.[appid]?.data;
    if (d) {
      r.nombre = r.nombre || d.name;
      r.descripcion = limpiarHTML(d.short_description) || r.descripcion;
      r.generos = (d.genres || []).map((g) => g.description).filter(Boolean);
      if (!r.anio) { const m = /(\d{4})/.exec(d.release_date?.date || ''); if (m) r.anio = Number(m[1]); }
      if (d.screenshots?.[0]?.path_full) r.urls.fondo.push(d.screenshots[0].path_full);
    }
  } catch (e) { log.aviso(`Steam appdetails ${appid}:`, e.message); }

  r.urls.portada.push(legado('library_600x900_2x.jpg'), legado('library_600x900.jpg'));
  r.urls.fondo.push(legado('library_hero.jpg'));
  r.urls.logo.push(legado('logo_2x.png'), legado('logo.png'));
  r.urls.cabecera.push(legado('header.jpg'));
  for (const k of Object.keys(r.urls)) r.urls[k] = r.urls[k].filter(Boolean);
  return r;
}

// ---------- SteamGridDB ----------
async function sgdb(ruta, clave) {
  const j = await pedirJSON(SGDB + ruta, { headers: { Authorization: `Bearer ${clave}` } });
  if (!j.success) throw new Error((j.errors || []).join(', ') || 'SteamGridDB sin éxito');
  return j.data;
}

async function buscarSGDB(termino, clave) {
  const datos = await sgdb(`/search/autocomplete/${encodeURIComponent(termino)}`, clave);
  return (datos || []).map((g) => ({
    fuente: 'steamgriddb', id: g.id, nombre: g.name,
    anio: g.release_date ? new Date(g.release_date * 1000).getUTCFullYear() : undefined,
    puntuacion: similitud(termino, g.name),
  }));
}

async function imagenesSGDB({ sgdbId, steamAppId, termino }, clave) {
  let id = sgdbId;
  if (!id && steamAppId) { try { id = (await sgdb(`/games/steam/${steamAppId}`, clave))?.id; } catch (_) { /* sigue */ } }
  if (!id && termino) {
    const lista = (await buscarSGDB(termino, clave)).sort((a, b) => b.puntuacion - a.puntuacion);
    if (lista[0] && lista[0].puntuacion >= 0.6) id = lista[0].id;
  }
  if (!id) return null;
  const filtro = 'types=static&nsfw=false&humor=false';
  const primeras = async (ruta) => { try { return (await sgdb(ruta, clave)).slice(0, 3).map((x) => x.url); } catch (_) { return []; } };
  let portada = await primeras(`/grids/game/${id}?dimensions=600x900,660x930,342x482&${filtro}`);
  if (!portada.length) portada = await primeras(`/grids/game/${id}?${filtro}`);
  return {
    sgdbId: id,
    urls: {
      portada,
      fondo: await primeras(`/heroes/game/${id}?${filtro}`),
      logo: await primeras(`/logos/game/${id}?${filtro}`),
      cabecera: await primeras(`/grids/game/${id}?dimensions=920x430,460x215&${filtro}`),
    },
  };
}

// ---------- IGDB ----------
let tokenIGDB = null;
async function token(claves) {
  if (tokenIGDB && tokenIGDB.caduca > Date.now() + 60000) return tokenIGDB.valor;
  const url = `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(claves.igdbClientId)}&client_secret=${encodeURIComponent(claves.igdbClientSecret)}&grant_type=client_credentials`;
  const j = await pedirJSON(url, { method: 'POST' });
  if (!j.access_token) throw new Error('Twitch no ha dado token (revisa igdbClientId e igdbClientSecret)');
  tokenIGDB = { valor: j.access_token, caduca: Date.now() + (j.expires_in || 3600) * 1000 };
  return tokenIGDB.valor;
}

const GENEROS_ES = {
  'Role-playing (RPG)': 'Rol', Shooter: 'Disparos', Adventure: 'Aventura', Platform: 'Plataformas', Puzzle: 'Puzle',
  Racing: 'Carreras', 'Real Time Strategy (RTS)': 'Estrategia en tiempo real', Strategy: 'Estrategia', Simulator: 'Simulación',
  Sport: 'Deportes', Fighting: 'Lucha', Indie: 'Indie', Arcade: 'Arcade', 'Hack and slash/Beat \'em up': 'Hack and slash',
  'Turn-based strategy (TBS)': 'Estrategia por turnos', Tactical: 'Táctico', 'Card & Board Game': 'Cartas y tablero',
  Music: 'Musical', MOBA: 'MOBA', 'Visual Novel': 'Novela visual', Pinball: 'Pinball', 'Point-and-click': 'Aventura gráfica',
};

async function igdb(cuerpo, claves) {
  const t = await token(claves);
  const r = await pedir('https://api.igdb.com/v4/games', {
    method: 'POST', body: cuerpo,
    headers: { 'Client-ID': claves.igdbClientId, Authorization: `Bearer ${t}`, Accept: 'application/json' },
  });
  if (!r.ok) throw new Error(`IGDB HTTP ${r.status}`);
  return r.json();
}

const CAMPOS_IGDB = 'fields name,summary,first_release_date,genres.name,cover.image_id,artworks.image_id,screenshots.image_id,external_games.uid,external_games.category,external_games.external_game_source;';

function desdeIGDB(g) {
  const img = (id, tam) => (id ? `https://images.igdb.com/igdb/image/upload/${tam}/${id}.jpg` : null);
  const steam = (g.external_games || []).find((e) => e.category === 1 || e.external_game_source === 1);
  return {
    igdbId: g.id,
    nombre: g.name,
    descripcion: g.summary,
    generos: (g.genres || []).map((x) => GENEROS_ES[x.name] || x.name),
    anio: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : undefined,
    steamAppId: steam && /^\d+$/.test(steam.uid) ? Number(steam.uid) : undefined,
    urls: {
      portada: [img(g.cover?.image_id, 't_cover_big_2x')].filter(Boolean),
      fondo: [img(g.artworks?.[0]?.image_id, 't_1080p'), img(g.screenshots?.[0]?.image_id, 't_1080p')].filter(Boolean),
      logo: [],
      cabecera: [img(g.artworks?.[0]?.image_id, 't_720p'), img(g.screenshots?.[0]?.image_id, 't_720p')].filter(Boolean),
    },
  };
}

async function buscarIGDB(termino, claves) {
  const lista = await igdb(`search "${termino.replace(/"/g, '')}"; ${CAMPOS_IGDB} limit 10;`, claves);
  return lista.map((g) => ({ ...desdeIGDB(g), fuente: 'igdb', id: g.id, puntuacion: similitud(termino, g.name), imagen: g.cover?.image_id ? `https://images.igdb.com/igdb/image/upload/t_cover_small/${g.cover.image_id}.jpg` : undefined }));
}

async function igdbPorId(id, claves) {
  const lista = await igdb(`${CAMPOS_IGDB} where id = ${Number(id)};`, claves);
  return lista[0] ? desdeIGDB(lista[0]) : null;
}

// ---------- Resolver un juego ----------
// juego: { nombre }, corr: correcciones de config/juegos.json, op: config.metadatos, claves
async function resolver(juego, corr, op, claves) {
  const termino = corr.buscarComo || corr.nombre || juego.nombre;
  const r = { nombre: corr.nombre || juego.nombre, fuente: 'ninguna', confianza: 0, errores: [], porFuente: {} };
  const hayIGDB = claves.igdbClientId && claves.igdbClientSecret;

  if (op.buscarEnInternet && !corr.soloImagenesLocales) {
    let steamId = corr.steamAppId ? Number(corr.steamAppId) : null;
    let infoIGDB = null;

    if (!steamId && !corr.igdbId && !corr.steamGridDbId) {
      try {
        const lista = (await buscarSteam(termino, op)).sort((a, b) => b.puntuacion - a.puntuacion);
        if (lista[0] && lista[0].puntuacion >= 0.6) { steamId = lista[0].id; r.confianza = lista[0].puntuacion; }
      } catch (e) { r.errores.push(`Steam: ${e.message}`); }
    } else if (steamId) r.confianza = 1;

    if (hayIGDB && (corr.igdbId || !steamId)) {
      try {
        if (corr.igdbId) { infoIGDB = await igdbPorId(corr.igdbId, claves); r.confianza = 1; } else {
          const lista = (await buscarIGDB(termino, claves)).sort((a, b) => b.puntuacion - a.puntuacion);
          if (lista[0] && lista[0].puntuacion >= 0.6) { infoIGDB = lista[0]; r.confianza = Math.max(r.confianza, lista[0].puntuacion); }
        }
        if (infoIGDB && !steamId && infoIGDB.steamAppId && !corr.igdbId) steamId = infoIGDB.steamAppId;
      } catch (e) { r.errores.push(`IGDB: ${e.message}`); }
    }

    let infoSteam = null;
    if (steamId) {
      try { infoSteam = await detallesSteam(steamId, op); } catch (e) { r.errores.push(`Steam: ${e.message}`); }
    }

    let infoSGDB = null;
    if (claves.steamgriddb) {
      try {
        infoSGDB = await imagenesSGDB({ sgdbId: corr.steamGridDbId, steamAppId: steamId, termino }, claves.steamgriddb);
      } catch (e) { r.errores.push(`SteamGridDB: ${e.message}`); }
    }

    r.porFuente = { steam: infoSteam?.urls, steamgriddb: infoSGDB?.urls, igdb: infoIGDB?.urls };
    const base = infoSteam || infoIGDB || {};
    r.fuente = infoSteam ? 'steam' : infoIGDB ? 'igdb' : infoSGDB ? 'steamgriddb' : 'ninguna';
    r.steamAppId = steamId || undefined;
    r.igdbId = infoIGDB?.igdbId;
    r.sgdbId = infoSGDB?.sgdbId;
    r.nombreEncontrado = base.nombre;
    r.descripcion = base.descripcion || infoIGDB?.descripcion;
    r.generos = base.generos?.length ? base.generos : infoIGDB?.generos;
    r.anio = base.anio || infoIGDB?.anio;
    if (!infoSteam && !infoIGDB && !infoSGDB) r.confianza = 0;
  }

  // Lo que escribas a mano siempre gana
  if (corr.descripcion) r.descripcion = corr.descripcion;
  if (corr.genero) r.generos = [corr.genero];
  if (corr.anio) r.anio = Number(corr.anio);
  return r;
}

// Lista de candidatos para la pantalla "Corregir datos"
async function candidatos(termino, op, claves) {
  const salida = [];
  const tareas = [
    buscarSteam(termino, op).then((l) => salida.push(...l.slice(0, 8))),
  ];
  if (claves.igdbClientId && claves.igdbClientSecret) tareas.push(buscarIGDB(termino, claves).then((l) => salida.push(...l.slice(0, 5).map(({ urls, ...x }) => x))));
  if (claves.steamgriddb) tareas.push(buscarSGDB(termino, claves.steamgriddb).then((l) => salida.push(...l.slice(0, 5))));
  const res = await Promise.allSettled(tareas);
  for (const x of res) if (x.status === 'rejected') log.aviso('Buscar candidatos:', x.reason?.message);
  return salida.sort((a, b) => b.puntuacion - a.puntuacion);
}

module.exports = { resolver, candidatos, usarFetch, pedir, similitud, normalizar, detallesSteam, buscarSteam };
