"""Ayudante de la consola: vigila la pantalla mientras se carga un juego.

Lo arranca la consola (Electron) y hablan por la entrada/salida estándar con una
línea JSON por mensaje. También se puede usar a mano para calibrar:

    python vigia.py --clasificar CARPETA_CON_CAPTURAS [--fase stream|app]
    python vigia.py --probar      (captura 10 segundos y dice qué ve)
"""
import argparse
import json
import os
import queue
import shutil
import sys
import threading
import time

import numpy as np
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)

import clasificador as cl  # noqa: E402
import ventanas  # noqa: E402
from captura import Capturador  # noqa: E402
from ocr import OCR  # noqa: E402

RAIZ = os.path.dirname(AQUI)

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

if sys.platform == "win32":
    try:  # coordenadas reales de píxel aunque Windows tenga escalado
        import ctypes

        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        pass

_lock = threading.Lock()


def enviar(evento, **datos):
    with _lock:
        sys.stdout.write(json.dumps({"evento": evento, **datos}, ensure_ascii=False) + "\n")
        sys.stdout.flush()


def registrar(nivel, mensaje):
    enviar("log", nivel=nivel, mensaje=mensaje)


TEXTOS = {
    "ninguna": "Abriendo GeForce NOW",
    "esperando": "Abriendo GeForce NOW",
    "app": "Conectando con el servidor",
    "neutra": "Iniciando la sesión",
    "steam": "Preparando tu partida",
    "carga": "Cargando el juego",
    "juego": "Casi listo",
}


def coincide(v, cfg, clave_exe, clave_titulo=None):
    exe = (v.get("exe") or "").lower()
    if exe and exe in [p.lower() for p in cfg.get(clave_exe, [])]:
        return True
    if clave_titulo:
        t = (v.get("titulo") or "").lower()
        return any(p.lower() in t for p in cfg.get(clave_titulo, []) if p)
    return False


class EstadoVentanas:
    """Qué parte de GeForce NOW hay delante."""

    def __init__(self, cfg):
        self.cfg = cfg
        self.gfn_visto = False
        self.stream_visto = False
        self.ultimo_resumen = None

    def leer(self):
        if not ventanas.DISPONIBLE:
            return "desconocida", {}
        fg = ventanas.primer_plano() or {}
        vis = ventanas.visibles()
        def es_stream(v):
            exe = (v.get("exe") or "").lower()
            return coincide(v, self.cfg, "procesosStreamer", "titulosStreamer") or ("geforcenow" in exe and "streamer" in exe)

        def es_app(v):
            return not es_stream(v) and (coincide(v, self.cfg, "procesosAppGFN") or "geforcenow" in (v.get("exe") or "").lower())

        hay_stream = any(es_stream(v) for v in vis)
        hay_app = any(es_app(v) for v in vis)
        if hay_stream:
            self.stream_visto = True
        if hay_stream or hay_app:
            self.gfn_visto = True
        if fg and es_stream(fg):
            fase = "stream"
        elif fg and es_app(fg):
            fase = "app"
        elif hay_stream:
            fase = "stream"
        elif hay_app:
            fase = "app"
        else:
            fase = "ninguna"
        resumen = f"{fase} | delante: {fg.get('exe', '?')} «{fg.get('titulo', '')}»"
        if resumen != self.ultimo_resumen:
            self.ultimo_resumen = resumen
            gfn = [f"{v['exe']} «{v['titulo']}»" for v in vis if es_stream(v) or es_app(v) or "geforce" in (v["exe"] + v["titulo"]).lower()]
            registrar("info", f"Ventanas: {resumen} | GeForce NOW: {gfn or 'ninguna'}")
        return fase, {"hayStream": hay_stream, "hayApp": hay_app}


class Decisor:
    """Decide, a partir de la secuencia de clasificaciones, qué hacer."""

    def __init__(self, cfg, t0):
        self.cfg = cfg
        self.t0 = t0
        self.seguidas = {}
        self.desde = {}
        self.mov_max = 0.0

    def _durante(self, clave, activo, t):
        if activo:
            self.desde.setdefault(clave, t)
            return t - self.desde[clave]
        self.desde.pop(clave, None)
        return 0.0

    def paso(self, t, fase, clase, motivo, movimiento):
        c = self.cfg
        trans = t - self.t0
        for k in ("error", "cola", "atencion"):
            self.seguidas[k] = self.seguidas.get(k, 0) + 1 if clase == k else 0
            if self.seguidas[k] >= 2:
                return ("atencion", k, motivo)

        if self._durante("app", fase == "app", t) > c.get("maxSegundosEnAppGFN", 120):
            return ("atencion", "app_bloqueada", "demasiado tiempo en el programa de GeForce NOW")
        if self._durante("ninguna", fase == "ninguna", t) > c.get("maxSegundosSinGFN", 30):
            return ("atencion", "gfn_no_abre", "GeForce NOW no aparece")

        # Steam: tolera huecos cortos (parpadeos) antes de reiniciar el contador
        if clase == "steam":
            self.desde.setdefault("steam", t)
            self.desde["steam_ultimo"] = t
        elif t - self.desde.get("steam_ultimo", -99) > 4:
            self.desde.pop("steam", None)
        if "steam" in self.desde and t - self.desde["steam"] > c.get("maxSegundosEnSteam", 45):
            return ("atencion", "steam", "Steam lleva demasiado tiempo en pantalla")

        dur = self._durante("juego", clase == "juego", t)
        if clase == "juego":
            self.mov_max = max(self.mov_max, movimiento)
        else:
            self.mov_max = 0.0
        if clase == "juego" and trans >= c.get("minimoSegundos", 8):
            if (dur >= c.get("segundosEstables", 4) and self.mov_max > 0.012) or dur >= c.get("segundosEstablesSinMovimiento", 12):
                return ("juego", "juego", f"{motivo}; estable {dur:.1f}s, movimiento {self.mov_max:.3f}")
        return None


class Depuracion:
    def __init__(self, activa, juego):
        self.carpeta = None
        if not activa:
            return
        base = os.path.join(RAIZ, "datos", "depuracion")
        os.makedirs(base, exist_ok=True)
        sesiones = sorted(d for d in os.listdir(base) if os.path.isdir(os.path.join(base, d)))
        for viejo in sesiones[:-7]:  # guarda solo las últimas 8 sesiones
            shutil.rmtree(os.path.join(base, viejo), ignore_errors=True)
        seguro = "".join(ch if ch.isalnum() or ch in " -_" else "_" for ch in (juego or "juego"))[:40].strip()
        self.carpeta = os.path.join(base, time.strftime("%Y%m%d-%H%M%S") + " " + seguro)
        os.makedirs(self.carpeta, exist_ok=True)
        self.n = 0
        self.ultima_clase = None

    def guardar(self, rgb, trans, fase, clase, motivo, r, texto):
        if not self.carpeta:
            return
        self.n += 1
        if clase != self.ultima_clase or self.n % 3 == 0:
            try:
                Image.fromarray(cl.reducir(rgb, 640, 360)).save(
                    os.path.join(self.carpeta, f"{trans:06.1f}s_{fase}_{clase}.jpg"), quality=80)
            except Exception:
                pass
        self.ultima_clase = clase
        with open(os.path.join(self.carpeta, "registro.txt"), "a", encoding="utf-8") as f:
            txt = (texto or "").replace("\n", " ")[:160]
            f.write(f"{trans:6.1f}s fase={fase:<8} clase={clase:<9} {motivo} | " + " ".join(f"{k}={v:.3f}" for k, v in r.items()) + (f" | ocr: {txt}" if txt else "") + "\n")

    def cerrar(self, texto):
        if self.carpeta:
            with open(os.path.join(self.carpeta, "registro.txt"), "a", encoding="utf-8") as f:
                f.write(f"==> {texto}\n")


class Vigia:
    def __init__(self):
        self.ordenes = queue.Queue()
        self.cfg = {}
        self.capt = None
        self.ocr = None
        self.modo = "parado"

    # ---------- entrada ----------
    def leer_entrada(self):
        for linea in sys.stdin:
            linea = linea.strip()
            if not linea:
                continue
            try:
                self.ordenes.put(json.loads(linea))
            except Exception:
                registrar("aviso", f"Orden no válida: {linea[:80]}")
        self.ordenes.put({"cmd": "salir"})

    def preparar(self, cfg):
        self.cfg = cfg or {}
        metodo = self.cfg.get("metodoCaptura", "mss")
        if self.capt is None or self.capt.metodo != metodo:
            self.capt = Capturador(metodo, registrar)
        if self.ocr is None and self.cfg.get("usarOCR", True):
            self.ocr = OCR(registrar)

    def capacidades(self):
        return {
            "captura": self.capt.metodo if self.capt else None,
            "ocr": bool(self.ocr and self.ocr.disponible),
            "idiomaOCR": self.ocr.idioma if self.ocr else None,
            "ventanas": ventanas.DISPONIBLE,
        }

    def ejecutar(self):
        threading.Thread(target=self.leer_entrada, daemon=True).start()
        self.preparar({})
        enviar("listo", capacidades=self.capacidades(), python=sys.version.split()[0])
        while True:
            orden = self.ordenes.get()
            if not self.atender(orden):
                break

    def atender(self, orden):
        cmd = orden.get("cmd")
        if cmd == "salir":
            return False
        if cmd == "configurar":
            self.preparar(orden.get("deteccion"))
            enviar("capacidades", capacidades=self.capacidades())
        elif cmd == "vigilar":
            self.preparar(orden.get("deteccion"))
            resultado = self.vigilar(orden.get("juego") or "juego")
            if resultado == "salir":
                return False
        elif cmd == "seguir":
            self.preparar(orden.get("deteccion") or self.cfg)
            if self.seguimiento(EstadoVentanas(self.cfg)) == "salir":
                return False
        elif cmd == "probar_captura":
            self.probar_captura()
        elif cmd == "frente":
            enviar("frente", ok=ventanas.traer_al_frente(int(orden.get("hwnd") or 0)))
        return True

    # Devuelve una orden pendiente si hay que interrumpir, o None
    def interrupcion(self, espera):
        try:
            o = self.ordenes.get(timeout=max(0.01, espera))
        except queue.Empty:
            return None
        if o.get("cmd") == "frente":
            enviar("frente", ok=ventanas.traer_al_frente(int(o.get("hwnd") or 0)))
            return None
        return o

    # ---------- vigilancia ----------
    def vigilar(self, juego):
        c = self.cfg
        palabras = c.get("palabras", {})
        intervalo = max(0.25, c.get("intervaloMs", 700) / 1000.0)
        refs = cl.Referencias(os.path.join(RAIZ, "capturas", "referencia"), registrar)
        dep = Depuracion(c.get("guardarCapturasDepuracion", True), juego)
        est = EstadoVentanas(c)
        t0 = time.monotonic()
        dec = Decisor(c, t0)
        previo = None
        texto = None
        ultimo_ocr = 0.0
        ultimo_estado = None
        negras = 0
        registrar("info", f"Vigilando la carga de «{juego}» con {self.capacidades()}")

        resultado = None
        while resultado is None:
            inicio = time.monotonic()
            t = inicio
            trans = t - t0
            fase, info = est.leer()

            # El usuario cerró GeForce NOW durante la carga
            if est.gfn_visto and fase == "ninguna" and trans > 5 and not info.get("hayApp") and not info.get("hayStream"):
                dec.desde.setdefault("cerrado", t)
                if t - dec.desde["cerrado"] > 4:
                    enviar("sesion_terminada", motivo="gfn_cerrado")
                    dep.cerrar("GeForce NOW cerrado durante la carga")
                    return "terminada"
            else:
                dec.desde.pop("cerrado", None)

            rgb = self.capt.capturar() if self.capt and self.capt.disponible else None
            if rgb is None:
                clase, motivo, r = ("neutra", "sin captura", {})
                mov = 0.0
            else:
                peq = cl.reducir(rgb)
                r, gris = cl.rasgos(peq, previo)
                previo = gris
                mov = r["movimiento"]
                if self.ocr and self.ocr.disponible and t - ultimo_ocr > 1.3:
                    ultimo_ocr = t
                    ancho = min(1600, rgb.shape[1])
                    img_ocr = rgb if rgb.shape[1] == ancho else cl.reducir(rgb, ancho, int(rgb.shape[0] * ancho / rgb.shape[1]))
                    texto = self.ocr.leer(img_ocr)
                ref = refs.mejor(cl.huella(peq)) if refs.items else None
                clase, motivo = cl.clasificar(r, texto, fase, palabras, ref, c.get("umbralReferencias", 0.86))
                negras = negras + 1 if (fase == "stream" and r["brillo"] < 3) else 0
                if negras == 25:
                    registrar("aviso", "La captura sale negra con el juego delante. Si pasa siempre, prueba \"metodoCaptura\": \"dxcam\" en config.json")
                dep.guardar(rgb, trans, fase, clase, motivo, r, texto)

            texto_estado = TEXTOS.get(clase if fase != "app" else "app", TEXTOS.get(fase, "Cargando"))
            if texto_estado != ultimo_estado:
                ultimo_estado = texto_estado
                enviar("estado", fase=fase, clase=clase, texto=texto_estado)

            d = dec.paso(t, fase, clase, motivo, mov)
            if d:
                tipo, que, porque = d
                dep.cerrar(f"{tipo}: {que} — {porque}")
                if tipo == "juego":
                    enviar("juego_iniciado", motivo=porque, segundos=round(trans, 1))
                else:
                    enviar("atencion", tipo=que, motivo=porque, segundos=round(trans, 1))
                resultado = "seguir"
                break

            o = self.interrupcion(intervalo - (time.monotonic() - inicio))
            if o is not None:
                cmd = o.get("cmd")
                dep.cerrar(f"interrumpido: {cmd}")
                if cmd == "salir":
                    return "salir"
                if cmd == "parar":
                    return "parado"
                self.ordenes.put(o)
                return "parado"

        return self.seguimiento(est)

    def seguimiento(self, est):
        """Tras quitar la pantalla de carga: avisa cuando se cierra el juego o GeForce NOW."""
        if not ventanas.DISPONIBLE:
            return "parado"
        sin_stream = None
        sin_gfn = None
        while True:
            fase, info = est.leer()
            t = time.monotonic()
            if est.stream_visto and not info.get("hayStream"):
                sin_stream = sin_stream or t
            else:
                sin_stream = None
            if est.gfn_visto and not info.get("hayStream") and not info.get("hayApp"):
                sin_gfn = sin_gfn or t
            else:
                sin_gfn = None
            if sin_stream and t - sin_stream > 3:
                enviar("sesion_terminada", motivo="juego_cerrado")
                return "terminada"
            if sin_gfn and t - sin_gfn > 3:
                enviar("sesion_terminada", motivo="gfn_cerrado")
                return "terminada"
            o = self.interrupcion(1.5)
            if o is not None:
                if o.get("cmd") == "salir":
                    return "salir"
                if o.get("cmd") != "parar":
                    self.ordenes.put(o)
                return "parado"

    def probar_captura(self):
        """La consola enseña un patrón de cuadros magenta/cian; si lo vemos, la exclusión no funciona."""
        rgb = self.capt.capturar() if self.capt and self.capt.disponible else None
        if rgb is None:
            enviar("prueba_captura", ok=False, visible=None, mensaje="No se pudo capturar la pantalla")
            return
        f = cl.reducir(rgb).astype(np.int16).reshape(-1, 3)
        magenta = (np.abs(f - np.array([255, 0, 255])).sum(axis=1) < 90).mean()
        cian = (np.abs(f - np.array([0, 255, 255])).sum(axis=1) < 90).mean()
        visible = float(magenta + cian) > 0.25
        enviar("prueba_captura", ok=not visible, visible=visible, proporcion=round(float(magenta + cian), 3), metodo=self.capt.metodo)


# ---------- uso a mano ----------
def clasificar_carpeta(carpeta, fase, cfg):
    ocr = OCR(lambda n, m: print(f"[{n}] {m}")) if cfg.get("usarOCR", True) else None
    refs = cl.Referencias(os.path.join(RAIZ, "capturas", "referencia"), lambda n, m: print(f"[{n}] {m}"))
    archivos = sorted(f for f in os.listdir(carpeta) if f.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp")))
    for f in archivos:
        rgb = np.asarray(Image.open(os.path.join(carpeta, f)).convert("RGB"))
        peq = cl.reducir(rgb)
        r, _ = cl.rasgos(peq)
        texto = ocr.leer(rgb) if ocr and ocr.disponible else None
        ref = refs.mejor(cl.huella(peq)) if refs.items else None
        clase, motivo = cl.clasificar(r, texto, fase, cfg.get("palabras", {}), ref, cfg.get("umbralReferencias", 0.86))
        print(f"{f:<40} -> {clase:<9} {motivo}")
        print("    " + " ".join(f"{k}={v:.3f}" for k, v in r.items()) + (f"  parecido={ref[2]:.2f} con {ref[0]}/{ref[1]}" if ref and ref[0] else ""))
        if texto:
            print(f"    texto: {texto[:200]}")


def leer_config():
    try:
        with open(os.path.join(RAIZ, "config", "config.json"), encoding="utf-8-sig") as f:
            return json.load(f).get("deteccion", {})
    except Exception as e:
        print(f"No se pudo leer config.json: {e}")
        return {}


def probar(segundos=10):
    cfg = leer_config()
    v = Vigia()
    v.preparar(cfg)
    print("Capacidades:", v.capacidades())
    est = EstadoVentanas(cfg)
    previo = None
    fin = time.monotonic() + segundos
    while time.monotonic() < fin:
        fase, _ = est.leer()
        rgb = v.capt.capturar()
        if rgb is None:
            print("sin captura")
        else:
            peq = cl.reducir(rgb)
            r, previo = cl.rasgos(peq, previo)
            texto = v.ocr.leer(rgb) if v.ocr and v.ocr.disponible else None
            clase, motivo = cl.clasificar(r, texto, fase, cfg.get("palabras", {}))
            print(f"fase={fase:<8} clase={clase:<9} {motivo}")
        time.sleep(1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--clasificar", metavar="CARPETA")
    ap.add_argument("--fase", default="stream", choices=["stream", "app", "ninguna", "desconocida"])
    ap.add_argument("--probar", action="store_true")
    a = ap.parse_args()
    if a.clasificar:
        clasificar_carpeta(a.clasificar, a.fase, leer_config())
    elif a.probar:
        probar()
    else:
        Vigia().ejecutar()


if __name__ == "__main__":
    main()
