// Modo demostración: solo se usa al abrir la interfaz en un navegador normal (sin
// Electron), para probar el diseño. En la consola de verdad no se carga.
const CDN = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/';

const JUEGOS = [
  [1091500, 'Cyberpunk 2077', ['Rol'], 2020, 'Cyberpunk 2077 es un RPG de aventura y acción de mundo abierto ambientado en el futuro sombrío de Night City, una peligrosa megalópolis obsesionada con el poder, el glamur y las incesantes modificaciones corporales.'],
  [1245620, 'Elden Ring', ['Acción', 'Rol'], 2022, 'Álzate, Sinluz, y que la gracia te guíe para abrazar el poder del Círculo de Elden y encumbrarte como señor del Círculo en las Tierras Intermedias.'],
  [1145350, 'Hades II', ['Acción', 'Rol'], 2025, 'Usa las artes oscuras para abrirte paso más allá del inframundo y enfréntate al Titán del Tiempo en esta continuación del galardonado juego de mazmorras de tipo rogue-like.'],
  [1086940, "Baldur's Gate 3", ['Aventura', 'Rol'], 2023, 'Reúne a tu grupo y regresa a los Reinos Olvidados en una historia de compañerismo y traición, sacrificio y supervivencia, y el atractivo del poder absoluto.'],
  [1551360, 'Forza Horizon 5', ['Carreras'], 2021, 'Explora los coloridos paisajes del mundo abierto de México con una acción de conducción ilimitada y divertida en cientos de los mejores coches del mundo.'],
  [1627720, 'Lies of P', ['Acción', 'Rol'], 2023, 'Lies of P es un emocionante soulslike que toma la historia de Pinocho, le da la vuelta y la sitúa en el oscuro y elegante telón de fondo de la Belle Époque.'],
  [1903340, 'Clair Obscur: Expedition 33', ['Rol'], 2025, 'Dirige a los miembros de la Expedición 33 en su misión para destruir a la Peintresse y evitar que vuelva a pintar la muerte.'],
  [292030, 'The Witcher 3: Wild Hunt', ['Rol'], 2015, 'Eres Geralt de Rivia, cazador de monstruos. Te encuentras en un continente devastado por la guerra e infestado de monstruos que podrás explorar a tu antojo.'],
  [1030300, 'Hollow Knight: Silksong', ['Acción', 'Aventura'], 2025, 'Descubre un vasto reino maldito en Hollow Knight: Silksong. Explora, lucha y sobrevive mientras asciendes a la cima de una tierra gobernada por la seda y el canto.'],
  [null, 'Fortnite', [], null, ''],
];

export function crearDemo() {
  const ahora = Date.now();
  let juegos = JUEGOS.map(([id, nombre, generos, anio, descripcion], i) => ({
    id: `demo-${i}`, nombre, clave: nombre, generos, anio, descripcion,
    favorito: i === 1 || i === 3, ultimaVez: i < 4 ? ahora - i * 86400000 : 0, vecesJugado: i < 4 ? 3 : 0,
    fuente: id ? 'steam' : 'ninguna', confianza: id ? 1 : 0, steamAppId: id, nombreEncontrado: id ? nombre : null,
    cargandoDatos: false, esGFN: true,
    imagenes: id ? { portada: `${CDN}${id}/library_600x900_2x.jpg`, fondo: `${CDN}${id}/library_hero.jpg`, logo: `${CDN}${id}/logo.png`, cabecera: `${CDN}${id}/header.jpg` } : { portada: null, fondo: null, logo: null, cabecera: null },
  }));
  const oyentes = { biblioteca: [], aviso: [], sesion: [], progreso: [], detector: [] };
  const emitir = (c, d) => oyentes[c].forEach((f) => f(d));
  const vacia = new URLSearchParams(location.search).has('vacia');
  return {
    estado: async () => ({
      juegos: vacia ? [] : juegos,
      ajustes: { sonidos: { activados: false, volumen: 0.5 }, ocultarCursorSegundos: 3, pantallaDeCarga: true, tiempoMaximo: 180, permitirApagarPC: true },
      carpetaAccesos: 'C:\\Users\\Jugador\\Consola-GFNow\\accesos',
      carpetaImagenes: 'C:\\Users\\Jugador\\Consola-GFNow\\imagenes',
      claves: { steamgriddb: false, igdb: false },
      detector: { ok: true, captura: 'mss', ocr: true, idiomaOCR: 'es-ES', ventanas: true },
      avisos: [], windows: true,
    }),
    jugar: async (id) => {
      setTimeout(() => emitir('sesion', { estado: 'jugando', id }), 1500);
      setTimeout(() => emitir('sesion', { estado: 'terminada', id, mensaje: 'Modo demostración: aquí empezaría el juego' }), 3000);
      return { ok: true };
    },
    favorito: async (id) => {
      juegos = juegos.map((j) => (j.id === id ? { ...j, favorito: !j.favorito } : j));
      setTimeout(() => emitir('biblioteca', juegos), 50);
      return juegos.find((j) => j.id === id).favorito;
    },
    ajuste: async () => true,
    reescanear: async () => ({ total: juegos.length, nuevos: 0 }),
    actualizar: async () => true,
    candidatos: async (texto) => [
      { fuente: 'steam', id: 1091500, nombre: 'Cyberpunk 2077', imagen: `${CDN}1091500/capsule_231x87.jpg`, puntuacion: 1 },
      { fuente: 'steam', id: 2138330, nombre: 'Cyberpunk 2077: Phantom Liberty', imagen: `${CDN}2138330/capsule_231x87.jpg`, puntuacion: 0.7 },
      { fuente: 'igdb', id: 1877, nombre: `${texto} (IGDB)`, anio: 2020, puntuacion: 0.6 },
    ],
    corregir: async () => true,
    probarCarga: async () => true,
    probarCaptura: async () => ({ ok: true, visible: false }),
    abrirCarpeta: async () => true,
    salir: async () => true,
    apagar: async () => true,
    alBiblioteca: (f) => oyentes.biblioteca.push(f),
    alAviso: (f) => oyentes.aviso.push(f),
    alProgreso: (f) => oyentes.progreso.push(f),
    alDetector: (f) => oyentes.detector.push(f),
    alSesion: (f) => oyentes.sesion.push(f),
  };
}
