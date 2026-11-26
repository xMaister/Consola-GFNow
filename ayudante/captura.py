"""Captura de la pantalla principal.

La pantalla de carga de la consola se marca en Windows como "excluida de capturas"
(WDA_EXCLUDEFROMCAPTURE, Windows 10 versión 2004 o posterior). Así, aunque esté
encima, aquí vemos lo que hay DEBAJO: GeForce NOW, Steam o el juego.
"""
import numpy as np


class Capturador:
    def __init__(self, metodo, registrar):
        self.registrar = registrar
        self.metodo = None
        self._mss = None
        self._dx = None
        self._ultimo = None
        if metodo == "dxcam":
            try:
                import dxcam

                self._dx = dxcam.create(output_idx=0, output_color="RGB")
                self.metodo = "dxcam"
            except Exception as e:
                registrar("aviso", f"dxcam no disponible ({e}); uso mss")
        if self.metodo is None:
            try:
                import mss

                self._mss = mss.mss()
                self.metodo = "mss"
            except Exception as e:
                registrar("error", f"No se puede capturar la pantalla: {e}")

    @property
    def disponible(self):
        return self.metodo is not None

    def capturar(self):
        """Devuelve un array HxWx3 RGB uint8 de la pantalla principal, o None."""
        try:
            if self._dx is not None:
                f = self._dx.grab()
                if f is not None:
                    self._ultimo = f
                return self._ultimo
            if self._mss is not None:
                mon = self._mss.monitors[1] if len(self._mss.monitors) > 1 else self._mss.monitors[0]
                img = self._mss.grab(mon)
                arr = np.frombuffer(img.bgra, dtype=np.uint8).reshape(img.height, img.width, 4)
                return arr[..., 2::-1].copy()  # BGRA -> RGB
        except Exception as e:
            self.registrar("aviso", f"Fallo al capturar: {e}")
        return None
