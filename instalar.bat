@echo off
setlocal
cd /d "%~dp0"
title Instalar la consola
echo.
echo  ==============================================
echo   Instalando la consola (no toca nada de Windows)
echo  ==============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo  [X] Falta Node.js. Descargalo de https://nodejs.org ^(version LTS^),
  echo      instalalo con las opciones por defecto y vuelve a abrir este archivo.
  pause
  exit /b 1
)

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (
  where python >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo  [X] Falta Python. Descargalo de https://www.python.org/downloads/
  echo      y al instalar marca "Add python.exe to PATH".
  pause
  exit /b 1
)

echo  [1/4] Descargando la interfaz ^(Electron^). Tarda un par de minutos...
call npm install --no-fund --no-audit
if errorlevel 1 (
  echo  [X] Ha fallado "npm install". Revisa tu conexion a internet y vuelve a probar.
  pause
  exit /b 1
)

echo.
echo  [2/4] Preparando el detector ^(Python^)...
if not exist "ayudante\.venv\Scripts\python.exe" (
  %PY% -m venv "ayudante\.venv"
  if errorlevel 1 (
    echo  [X] No se ha podido crear el entorno de Python.
    pause
    exit /b 1
  )
)
"ayudante\.venv\Scripts\python.exe" -m pip install --upgrade pip --quiet
"ayudante\.venv\Scripts\python.exe" -m pip install -r "ayudante\requirements.txt" --quiet
if errorlevel 1 (
  echo  [X] No se han podido instalar los paquetes del detector.
  echo      La consola funcionara, pero la pantalla de carga se quitara por tiempo.
)

echo.
echo  [3/4] Lectura de texto de pantalla ^(opcional^)...
"ayudante\.venv\Scripts\python.exe" -m pip install -r "ayudante\requirements-ocr.txt" --quiet
if errorlevel 1 echo  [!] No se ha podido instalar. No pasa nada: el detector usa el resto de senales.

echo.
echo  [4/4] Archivo de claves...
if not exist "config\claves.json" (
  copy "config\claves.ejemplo.json" "config\claves.json" >nul
  echo      Creado config\claves.json ^(vacio; las claves son opcionales^).
) else (
  echo      Ya existia config\claves.json; no se toca.
)

echo.
choice /c SN /m "  Crear un acceso directo 'Consola' en el escritorio"
if errorlevel 2 goto fin
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Consola.lnk')); $s.TargetPath='%~dp0node_modules\electron\dist\electron.exe'; $s.Arguments='\"%~dp0.\"'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%~dp0app\ui\icono.ico'; $s.Description='Consola para GeForce NOW'; $s.Save()"
echo      Acceso directo creado en el escritorio.

:fin
echo.
echo  Listo. Para abrir la consola: doble clic en arrancar.bat
echo  ^(o en el acceso directo "Consola" del escritorio^).
echo.
pause
