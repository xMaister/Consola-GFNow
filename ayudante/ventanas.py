"""Lectura de ventanas de Windows (solo lectura: título y programa de cada ventana).

No toca ninguna ventana salvo cuando la consola pide traerse a sí misma al frente.
"""
import ctypes
import os
import sys

DISPONIBLE = sys.platform == "win32"

if DISPONIBLE:
    from ctypes import wintypes

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32.EnumWindows.argtypes = [WNDENUMPROC, wintypes.LPARAM]
    user32.GetWindowTextLengthW.argtypes = [wintypes.HWND]
    user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    user32.IsWindowVisible.argtypes = [wintypes.HWND]
    user32.IsIconic.argtypes = [wintypes.HWND]
    user32.GetForegroundWindow.restype = wintypes.HWND
    user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    user32.SetForegroundWindow.argtypes = [wintypes.HWND]
    user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    kernel32.OpenProcess.restype = wintypes.HANDLE
    kernel32.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]

_cache_exe = {}


def _exe(hwnd):
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    if pid.value in _cache_exe:
        return _cache_exe[pid.value]
    nombre = ""
    h = kernel32.OpenProcess(0x1000, False, pid.value)  # PROCESS_QUERY_LIMITED_INFORMATION
    if h:
        buf = ctypes.create_unicode_buffer(1024)
        tam = wintypes.DWORD(1024)
        if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(tam)):
            nombre = os.path.basename(buf.value)
        kernel32.CloseHandle(h)
    if len(_cache_exe) > 500:
        _cache_exe.clear()
    _cache_exe[pid.value] = nombre
    return nombre


def _titulo(hwnd):
    n = user32.GetWindowTextLengthW(hwnd)
    if n <= 0:
        return ""
    buf = ctypes.create_unicode_buffer(n + 1)
    user32.GetWindowTextW(hwnd, buf, n + 1)
    return buf.value


def primer_plano():
    """(hwnd, título, exe) de la ventana activa."""
    if not DISPONIBLE:
        return None
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None
    return {"hwnd": int(hwnd), "titulo": _titulo(hwnd), "exe": _exe(hwnd)}


def visibles():
    """Ventanas visibles con título."""
    if not DISPONIBLE:
        return []
    salida = []

    def cb(hwnd, _):
        if user32.IsWindowVisible(hwnd):
            t = _titulo(hwnd)
            if t:
                salida.append({"hwnd": int(hwnd), "titulo": t, "exe": _exe(hwnd), "minimizada": bool(user32.IsIconic(hwnd))})
        return True

    user32.EnumWindows(WNDENUMPROC(cb), 0)
    return salida


def traer_al_frente(hwnd):
    """Pone delante la ventana de la consola (truco de la tecla Alt para que Windows lo permita)."""
    if not DISPONIBLE or not hwnd:
        return False
    if user32.IsIconic(hwnd):
        user32.ShowWindow(hwnd, 9)  # SW_RESTORE
    user32.keybd_event(0x12, 0, 0, 0)  # Alt pulsada
    ok = bool(user32.SetForegroundWindow(hwnd))
    user32.keybd_event(0x12, 0, 2, 0)  # Alt suelta
    return ok
