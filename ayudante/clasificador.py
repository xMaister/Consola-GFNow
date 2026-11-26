"""Clasifica cada captura de pantalla.

Señales que se combinan (de más a menos fiable):
  1. Capturas de referencia tuyas (capturas/referencia/<estado>/): si la pantalla se
     parece mucho a una de ellas, gana esa.
  2. Texto leído con el OCR de Windows (palabras configurables en config.json).
  3. Aspecto: pantalla negra/gris lisa, colores típicos del cliente de Steam.
La ventana que está delante (programa de GeForce NOW o su ventana de streaming) la
decide vigia.py y llega aquí como "fase".
"""
import os
import re
import unicodedata

import numpy as np
from PIL import Image

ANCHO, ALTO = 320, 180

# Colores típicos del cliente de Steam (fondos azul grisáceo oscuros)
PALETA_STEAM = np.array([
    (23, 26, 33), (27, 40, 56), (42, 71, 94), (30, 35, 41), (35, 38, 46), (14, 20, 27),
    (32, 36, 43), (22, 32, 45), (50, 53, 60), (61, 68, 80), (37, 40, 47), (19, 23, 29),
], dtype=np.float32)

CARPETA_A_CLASE = {"gfn_carga": "carga", "cola": "cola", "error": "error", "steam": "steam", "juego": "juego", "atencion": "atencion"}


def normalizar_texto(t):
    t = unicodedata.normalize("NFD", t or "").encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", t)).strip()


def reducir(rgb, ancho=ANCHO, alto=ALTO):
    return np.asarray(Image.fromarray(rgb).resize((ancho, alto), Image.BILINEAR), dtype=np.uint8)


def huella(rgb_peq):
    """Huella para comparar con las capturas de referencia."""
    g = np.asarray(Image.fromarray(rgb_peq).convert("L").resize((64, 36), Image.BILINEAR), dtype=np.float32).ravel()
    g = g - g.mean()
    n = np.linalg.norm(g)
    g = g / n if n > 1e-6 else g
    q = (rgb_peq // 64).reshape(-1, 3).astype(np.int32)
    hist = np.bincount(q[:, 0] * 16 + q[:, 1] * 4 + q[:, 2], minlength=64).astype(np.float32)
    hist /= max(hist.sum(), 1)
    return g, hist


def parecido(h1, h2):
    ncc = float(np.dot(h1[0], h2[0]))
    inter = float(np.minimum(h1[1], h2[1]).sum())
    return 0.65 * max(ncc, 0.0) + 0.35 * inter


def rasgos(rgb_peq, previo_gris=None):
    f = rgb_peq.astype(np.float32)
    gris = f.mean(axis=2)
    mx = f.max(axis=2)
    mn = f.min(axis=2)
    croma = (mx - mn) / 255.0  # viveza del color (no se dispara en colores oscuros)
    pix = f.reshape(-1, 3)[::3]
    d = np.sqrt(((pix[:, None, :] - PALETA_STEAM[None, :, :]) ** 2).sum(axis=2)).min(axis=1)
    r = {
        "brillo": float(gris.mean()),
        "contraste": float(gris.std()),
        "croma": float(croma.mean()),
        "paletaSteam": float((d < 14).mean()),
        "movimiento": float(np.abs(gris - previo_gris).mean() / 255.0) if previo_gris is not None else 0.0,
    }
    return r, gris


def contar(texto_norm, palabras):
    encontradas = []
    for p in palabras or []:
        pn = normalizar_texto(p)
        if pn and re.search(r"(?<![a-z0-9])" + re.escape(pn) + r"(?![a-z0-9])", texto_norm):
            encontradas.append(pn)
    return encontradas


class Referencias:
    def __init__(self, carpeta, registrar):
        self.items = []
        if not os.path.isdir(carpeta):
            return
        for sub in sorted(os.listdir(carpeta)):
            clase = CARPETA_A_CLASE.get(sub)
            ruta = os.path.join(carpeta, sub)
            if not clase or not os.path.isdir(ruta):
                continue
            for f in sorted(os.listdir(ruta)):
                if f.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp")):
                    try:
                        img = np.asarray(Image.open(os.path.join(ruta, f)).convert("RGB"))
                        self.items.append((clase, f, huella(reducir(img))))
                    except Exception as e:
                        registrar("aviso", f"No se pudo leer la referencia {sub}/{f}: {e}")
        if self.items:
            registrar("info", f"Capturas de referencia cargadas: {len(self.items)}")

    def mejor(self, h):
        mejor = (None, None, 0.0)
        for clase, nombre, hr in self.items:
            s = parecido(h, hr)
            if s > mejor[2]:
                mejor = (clase, nombre, s)
        return mejor


def clasificar(r, texto, fase, palabras, ref=None, umbral=0.86):
    """Devuelve (clase, motivo).

    clase: error | cola | atencion | app | esperando | carga | steam | neutra | juego
    fase:  app (programa de GeForce NOW delante) | stream (ventana de juego) | ninguna | desconocida
    """
    if ref and ref[0] and ref[2] >= umbral:
        return ref[0], f"referencia {ref[1]} ({ref[2]:.2f})"

    t = normalizar_texto(texto) if texto else ""
    if t:
        e = contar(t, palabras.get("error"))
        if e:
            return "error", f"texto: {', '.join(e)}"
        if fase in ("app", "desconocida", "ninguna"):
            c = contar(t, palabras.get("cola"))
            if c:
                return "cola", f"texto: {', '.join(c)}"
        if fase == "app":
            a = contar(t, palabras.get("atencion"))
            if a:
                return "atencion", f"texto: {', '.join(a)}"

    if fase == "app":
        return "app", "programa de GeForce NOW delante"
    if fase == "ninguna":
        return "esperando", "GeForce NOW todavía no está delante"

    if r["contraste"] < 9 or r["brillo"] < 10:
        return "neutra", f"pantalla lisa (brillo {r['brillo']:.0f}, contraste {r['contraste']:.1f})"

    s = contar(t, palabras.get("steam")) if t else []
    pal = r["paletaSteam"]
    if len(s) >= 3 or (len(s) >= 2 and pal > 0.2) or ("steam" in s and pal > 0.3) or (pal > 0.7 and r["croma"] < 0.2 and r["contraste"] < 35):
        return "steam", f"steam (palabras: {', '.join(s) or '-'}; colores {pal:.2f})"

    if t:
        c = contar(t, palabras.get("carga"))
        if c:
            return "carga", f"texto: {', '.join(c)}"

    return "juego", "nada conocido en pantalla"
