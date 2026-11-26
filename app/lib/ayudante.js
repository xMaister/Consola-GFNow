// Arranca y habla con el ayudante de Python (ayudante/vigia.py).
// Si Python no está instalado, la consola funciona igual: la pantalla de carga
// se quita por tiempo.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const readline = require('readline');
const rutas = require('./rutas');
const log = require('./registro');

class Ayudante extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.listo = false;
    this.capacidades = null;
    this.reinicios = 0;
    this.motivoNoDisponible = 'arrancando';
    this.cerrando = false;
  }

  python() {
    const venv = process.platform === 'win32'
      ? path.join(rutas.ayudante, '.venv', 'Scripts', 'python.exe')
      : path.join(rutas.ayudante, '.venv', 'bin', 'python');
    if (fs.existsSync(venv)) return venv;
    return process.platform === 'win32' ? 'python' : 'python3';
  }

  arrancar() {
    if (this.proc) return;
    const exe = this.python();
    const script = path.join(rutas.ayudante, 'vigia.py');
    log.info(`Arrancando ayudante: ${exe}`);
    let proc;
    try {
      proc = spawn(exe, ['-u', script], { cwd: rutas.ayudante, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    } catch (e) {
      this.noDisponible(`no se pudo arrancar Python (${e.message})`);
      return;
    }
    this.proc = proc;
    if (this.configInicial) this.enviar({ cmd: 'configurar', deteccion: this.configInicial() });
    proc.on('error', (e) => this.noDisponible(`no se encuentra Python (${e.code || e.message}). Ejecuta instalar.bat`));
    readline.createInterface({ input: proc.stdout }).on('line', (l) => this.recibir(l));
    let errores = '';
    proc.stderr.on('data', (d) => { errores = (errores + d.toString()).slice(-2000); });
    proc.on('exit', (codigo) => {
      this.proc = null;
      this.listo = false;
      if (this.cerrando) return;
      log.aviso(`El ayudante se ha cerrado (código ${codigo}). ${errores.trim().split('\n').slice(-3).join(' | ')}`);
      if (/ModuleNotFoundError|No module named/.test(errores)) {
        this.noDisponible('faltan paquetes de Python. Ejecuta instalar.bat');
        return;
      }
      if (this.reinicios < 3) {
        this.reinicios++;
        setTimeout(() => this.arrancar(), 1500);
      } else this.noDisponible('se ha cerrado varias veces; mira datos/registros');
    });
  }

  noDisponible(motivo) {
    this.listo = false;
    this.motivoNoDisponible = motivo;
    log.aviso(`Detector no disponible: ${motivo}`);
    this.emit('capacidades', null);
  }

  recibir(linea) {
    let m;
    try { m = JSON.parse(linea); } catch (_) { log.info(`[ayudante] ${linea}`); return; }
    if (m.evento === 'log') {
      (m.nivel === 'error' ? log.error : m.nivel === 'aviso' ? log.aviso : log.info)(`[detector] ${m.mensaje}`);
      return;
    }
    if (m.evento === 'listo' || m.evento === 'capacidades') {
      this.listo = true;
      this.capacidades = m.capacidades;
      this.motivoNoDisponible = null;
      if (m.evento === 'listo') log.info(`Detector listo (Python ${m.python}):`, m.capacidades);
      this.emit('capacidades', m.capacidades);
      return;
    }
    this.emit(m.evento, m);
  }

  enviar(orden) {
    if (!this.proc || !this.proc.stdin.writable) return false;
    this.proc.stdin.write(JSON.stringify(orden) + '\n');
    return true;
  }

  disponible() { return this.listo && !!this.capacidades?.captura; }

  cerrar() {
    this.cerrando = true;
    if (this.proc) {
      this.enviar({ cmd: 'salir' });
      const p = this.proc;
      setTimeout(() => { try { p.kill(); } catch (_) { /* ya cerrado */ } }, 800);
    }
  }
}

module.exports = new Ayudante();
