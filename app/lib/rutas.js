// Rutas del proyecto. Todo vive dentro de la carpeta del proyecto para que sea
// fácil de borrar (desinstalar = borrar la carpeta).
const path = require('path');

const raiz = path.resolve(__dirname, '..', '..');

function resolver(p) {
  if (!p) return raiz;
  const expandido = String(p).replace(/%([^%]+)%/g, (_, v) => process.env[v] || `%${v}%`);
  return path.isAbsolute(expandido) ? expandido : path.join(raiz, expandido);
}

module.exports = {
  raiz,
  resolver,
  config: path.join(raiz, 'config', 'config.json'),
  claves: path.join(raiz, 'config', 'claves.json'),
  juegos: path.join(raiz, 'config', 'juegos.json'),
  datos: path.join(raiz, 'datos'),
  biblioteca: path.join(raiz, 'datos', 'biblioteca.json'),
  cache: path.join(raiz, 'datos', 'cache'),
  registros: path.join(raiz, 'datos', 'registros'),
  depuracion: path.join(raiz, 'datos', 'depuracion'),
  ui: path.join(raiz, 'app', 'ui'),
  ayudante: path.join(raiz, 'ayudante'),
  capturas: path.join(raiz, 'capturas'),
};
