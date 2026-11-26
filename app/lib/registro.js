// Registro sencillo en datos/registros/consola-AAAA-MM-DD.log
const fs = require('fs');
const path = require('path');
const rutas = require('./rutas');

let archivo = null;

function preparar() {
  fs.mkdirSync(rutas.registros, { recursive: true });
  const hoy = new Date().toISOString().slice(0, 10);
  archivo = path.join(rutas.registros, `consola-${hoy}.log`);
  // Borra registros de más de 14 días
  try {
    const limite = Date.now() - 14 * 24 * 3600 * 1000;
    for (const f of fs.readdirSync(rutas.registros)) {
      const p = path.join(rutas.registros, f);
      if (fs.statSync(p).mtimeMs < limite) fs.unlinkSync(p);
    }
  } catch (_) { /* da igual */ }
}

function escribir(nivel, partes) {
  const texto = partes.map((p) => (p instanceof Error ? p.stack || p.message : typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  const linea = `${new Date().toISOString()} [${nivel}] ${texto}`;
  if (nivel === 'ERROR') console.error(linea); else console.log(linea);
  try {
    if (!archivo) preparar();
    fs.appendFileSync(archivo, linea + '\n');
  } catch (_) { /* sin registro en disco */ }
}

module.exports = {
  info: (...p) => escribir('INFO', p),
  aviso: (...p) => escribir('AVISO', p),
  error: (...p) => escribir('ERROR', p),
};
