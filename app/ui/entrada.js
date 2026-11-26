// Mando (API Gamepad del navegador: el Xbox Elite Series 2 por el adaptador se ve
// como un mando estándar), teclado y ratón → acciones de la consola.
//
// Acciones: arriba, abajo, izquierda, derecha, aceptar (A), atras (B),
// menu (≡), favorito (Y), borrar (X), paginaIzq (LB), paginaDer (RB).

const BOTONES = { 0: 'aceptar', 1: 'atras', 2: 'borrar', 3: 'favorito', 4: 'paginaIzq', 5: 'paginaDer', 9: 'menu', 8: 'menu', 12: 'arriba', 13: 'abajo', 14: 'izquierda', 15: 'derecha' };
const REPETIBLES = new Set(['arriba', 'abajo', 'izquierda', 'derecha', 'borrar']);
const ESPERA_INICIAL = 380;
const REPETICION = 115;
const ZONA_MUERTA = 0.55;

const TECLAS = {
  ArrowUp: 'arriba', ArrowDown: 'abajo', ArrowLeft: 'izquierda', ArrowRight: 'derecha',
  Enter: 'aceptar', ' ': 'aceptar', Escape: 'atras', Backspace: 'atras',
  F1: 'menu', ContextMenu: 'menu', m: 'menu', M: 'menu', f: 'favorito', F: 'favorito',
  PageUp: 'paginaIzq', PageDown: 'paginaDer',
};

export class Entrada {
  // alDispositivo('mando' | 'teclado'): avisa de qué se está usando, para adaptar la ayuda
  constructor(alAccion, { alTecla, alDispositivo } = {}) {
    this.alAccion = alAccion;
    this.alTecla = alTecla; // devuelve true si la tecla se ha consumido (p. ej. teclado en pantalla)
    this.alDispositivo = alDispositivo;
    this.pulsado = new Map(); // accion -> { desde, siguiente }
    window.addEventListener('keydown', (e) => this.tecla(e));
    window.addEventListener('gamepadconnected', () => this.bucle());
    this.bucle();
  }

  tecla(e) {
    if (this.alTecla && this.alTecla(e)) { e.preventDefault(); return; }
    const a = TECLAS[e.key];
    if (!a) return;
    e.preventDefault();
    this.alDispositivo?.('teclado');
    this.alAccion(a, { repetida: e.repeat });
  }

  bucle() {
    if (this._activo) return;
    this._activo = true;
    const paso = (t) => {
      this.leerMandos(t);
      requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }

  leerMandos(t) {
    // Solo si la ventana está delante (si estás jugando, el mando es para el juego)
    if (document.hidden || !document.hasFocus()) { this.pulsado.clear(); return; }
    const activas = new Set();
    for (const m of navigator.getGamepads ? navigator.getGamepads() : []) {
      if (!m || !m.connected) continue;
      m.buttons.forEach((b, i) => { if (b.pressed && BOTONES[i]) activas.add(BOTONES[i]); });
      const [x = 0, y = 0] = m.axes;
      if (x < -ZONA_MUERTA) activas.add('izquierda');
      if (x > ZONA_MUERTA) activas.add('derecha');
      if (y < -ZONA_MUERTA) activas.add('arriba');
      if (y > ZONA_MUERTA) activas.add('abajo');
    }
    for (const a of [...this.pulsado.keys()]) if (!activas.has(a)) this.pulsado.delete(a);
    for (const a of activas) {
      const p = this.pulsado.get(a);
      if (!p) {
        this.pulsado.set(a, { siguiente: t + ESPERA_INICIAL });
        this.alDispositivo?.('mando');
        this.alAccion(a, { repetida: false });
      } else if (REPETIBLES.has(a) && t >= p.siguiente) {
        p.siguiente = t + REPETICION;
        this.alAccion(a, { repetida: true });
      }
    }
  }
}
