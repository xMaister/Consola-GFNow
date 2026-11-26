"""OCR con el motor que ya incluye Windows 10/11 (Windows.Media.Ocr).

Es opcional: si no está instalado (requirements-ocr.txt) o falla, devuelve None.
"""
import asyncio
import sys

import numpy as np


class OCR:
    def __init__(self, registrar):
        self.motor = None
        self.idioma = None
        self.bucle = None
        self.registrar = registrar
        if sys.platform != "win32":
            return
        try:
            from winrt.windows.media.ocr import OcrEngine  # noqa
            from winrt.windows.globalization import Language  # noqa

            self._OcrEngine = OcrEngine
            motor = OcrEngine.try_create_from_user_profile_languages()
            if motor is None:
                for codigo in ("es-ES", "es", "en-US"):
                    try:
                        lang = Language(codigo)
                        if OcrEngine.is_language_supported(lang):
                            motor = OcrEngine.try_create_from_language(lang)
                            break
                    except Exception:
                        pass
            if motor is None:
                registrar("aviso", "OCR: Windows no tiene ningún idioma de OCR instalado")
                return
            self.motor = motor
            self.idioma = str(motor.recognizer_language.language_tag)
            self.bucle = asyncio.new_event_loop()
        except Exception as e:  # paquete no instalado u otro problema
            registrar("info", f"OCR no disponible ({e.__class__.__name__}: {e})")

    @property
    def disponible(self):
        return self.motor is not None

    def leer(self, rgb):
        """rgb: array HxWx3 uint8. Devuelve el texto leído o None."""
        if not self.motor:
            return None
        try:
            from winrt.windows.graphics.imaging import BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap
            from winrt.windows.storage.streams import DataWriter

            h, w = rgb.shape[:2]
            bgra = np.empty((h, w, 4), dtype=np.uint8)
            bgra[..., 0] = rgb[..., 2]
            bgra[..., 1] = rgb[..., 1]
            bgra[..., 2] = rgb[..., 0]
            bgra[..., 3] = 255
            escritor = DataWriter()
            escritor.write_bytes(bgra.tobytes())
            bmp = SoftwareBitmap.create_copy_from_buffer(
                escritor.detach_buffer(), BitmapPixelFormat.BGRA8, w, h, BitmapAlphaMode.PREMULTIPLIED
            )
            resultado = self.bucle.run_until_complete(self._reconocer(bmp))
            return resultado.text or ""
        except Exception as e:
            self.registrar("aviso", f"OCR falló y se desactiva: {e}")
            self.motor = None
            return None

    async def _reconocer(self, bmp):
        return await self.motor.recognize_async(bmp)
