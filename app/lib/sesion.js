// Una partida: pantalla de carga encima → lanzar el acceso directo → esperar a
// que el detector diga que el juego ya se ve → fundido → volver al lanzador al acabar.
const { shell, globalShortcut } = require('electron');
const config = require('./config');
const ayudante = require('./ayudante');
const log = require('./registro');

const MENSAJES = {
  cola: 'GeForce NOW te ha puesto en cola',
  error: 'GeForce NOW muestra un error',
  atencion: 'GeForce NOW necesita que hagas algo',
  app_bloqueada: 'La carga va lenta. Te enseño GeForce NOW',
  gfn_no_abre: 'GeForce NOW no se ha abierto',
  steam: 'El juego no arranca solo. Te dejo Steam',
  tiempo: 'Ha pasado el tiempo máximo de carga',
  sin_detector: 'Te dejo ver GeForce NOW',
};

const ATAJO_QUITAR = 'CommandOrControl+Alt+Q';

class Sesion {
  constructor() {
    this.activa = null;
    this.ventanas = null; // { principal, carga, mostrarCarga, ocultarCarga, volver }
    ayudante.on('estado', (m) => this.alEstado(m));
    ayudante.on('juego_iniciado', (m) => this.alJuegoIniciado(m));
    ayudante.on('atencion', (m) => this.alAtencion(m));
    ayudante.on('sesion_terminada', (m) => this.alTerminar(m));
  }

  enCurso() { return !!this.activa; }

  avisarUI(datos) {
    const p = this.ventanas?.principal();
    if (p && !p.isDestroyed()) p.webContents.send('sesion', datos);
  }

  async jugar(juego, datosUI) {
    if (this.activa) return { ok: false, motivo: 'Ya hay un juego en marcha' };
    const cfg = config.obtener();
    const conCarga = cfg.pantallaDeCarga.activada;
    const s = { juego, inicio: Date.now(), conCarga, cargaVisible: false, temporizadores: [] };
    this.activa = s;
    log.info(`Jugar: ${juego.nombre} (${juego.acceso})`);
    this.avisarUI({ estado: 'lanzando', id: juego.id });

    if (conCarga) {
      await this.ventanas.mostrarCarga({ ...datosUI, estado: 'Abriendo GeForce NOW' });
      s.cargaVisible = true;
      try { globalShortcut.register(ATAJO_QUITAR, () => this.quitarCarga('manual')); } catch (_) { /* ocupado */ }
    }

    // Lanzar el acceso directo tal cual (como un doble clic)
    let error = '';
    if (process.platform === 'win32') {
      error = await shell.openPath(juego.acceso);
    } else {
      log.aviso('No es Windows: se simula el lanzamiento (modo de prueba)');
    }
    if (error) {
      log.error(`No se pudo abrir el acceso directo: ${error}`);
      await this.finalizar({ volver: true, mensaje: 'No se ha podido abrir el acceso directo' });
      return { ok: false, motivo: error };
    }

    setTimeout(() => { if (this.activa === s) this.ventanas.ocultarPrincipal(); }, conCarga ? 400 : 2500);

    const det = cfg.deteccion;
    if (ayudante.disponible()) {
      ayudante.enviar({ cmd: 'vigilar', juego: juego.nombre, deteccion: det });
    } else {
      log.aviso(`Sin detector (${ayudante.motivoNoDisponible}); la pantalla de carga se quitará por tiempo`);
      if (conCarga) s.temporizadores.push(setTimeout(() => this.quitarCarga('sin_detector'), cfg.pantallaDeCarga.sinDetectorSegundos * 1000));
    }
    if (conCarga) s.temporizadores.push(setTimeout(() => this.quitarCarga('tiempo'), cfg.pantallaDeCarga.tiempoMaximoSegundos * 1000));
    return { ok: true };
  }

  alEstado(m) {
    if (!this.activa?.cargaVisible) return;
    this.ventanas.carga()?.webContents.send('carga', { estado: m.texto, paso: m.fase === 'app' ? 'app' : m.clase });
  }

  alJuegoIniciado(m) {
    if (!this.activa) return;
    log.info(`Juego detectado a los ${m.segundos}s: ${m.motivo}`);
    this.quitarCarga('juego');
  }

  alAtencion(m) {
    if (!this.activa) return;
    log.info(`Atención (${m.tipo}) a los ${m.segundos}s: ${m.motivo}`);
    if (m.tipo === 'gfn_no_abre') { this.finalizar({ volver: true, mensaje: MENSAJES.gfn_no_abre }); return; }
    this.quitarCarga(m.tipo);
  }

  alTerminar(m) {
    if (!this.activa) return;
    log.info(`Sesión terminada (${m.motivo})`);
    const volver = config.obtener().pantallaDeCarga.volverAlLanzadorAlTerminar;
    this.finalizar({ volver });
  }

  async quitarCarga(motivo) {
    const s = this.activa;
    if (!s || !s.cargaVisible) return;
    s.cargaVisible = false;
    s.temporizadores.forEach(clearTimeout);
    s.temporizadores = [];
    try { globalShortcut.unregister(ATAJO_QUITAR); } catch (_) { /* nada */ }
    const mensaje = motivo === 'juego' || motivo === 'manual' ? null : MENSAJES[motivo];
    if (motivo === 'tiempo' || motivo === 'sin_detector' || motivo === 'manual') {
      // el detector deja de mirar la pantalla, pero sigue atento al final de la partida
      ayudante.enviar({ cmd: 'parar' });
      ayudante.enviar({ cmd: 'seguir', deteccion: config.obtener().deteccion });
    }
    log.info(`Se quita la pantalla de carga (${motivo}) a los ${Math.round((Date.now() - s.inicio) / 1000)}s`);
    await this.ventanas.ocultarCarga(mensaje);
    this.avisarUI({ estado: 'jugando', id: s.juego.id });
  }

  async finalizar({ volver, mensaje } = {}) {
    const s = this.activa;
    if (!s) return;
    s.temporizadores.forEach(clearTimeout);
    try { globalShortcut.unregister(ATAJO_QUITAR); } catch (_) { /* nada */ }
    ayudante.enviar({ cmd: 'parar' });
    if (s.cargaVisible) { s.cargaVisible = false; await this.ventanas.ocultarCarga(mensaje); }
    this.activa = null;
    if (volver) this.ventanas.volver();
    this.avisarUI({ estado: 'terminada', id: s.juego.id, mensaje: volver ? mensaje : null });
  }
}

module.exports = new Sesion();
