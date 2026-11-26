@echo off
rem Arrastra una carpeta con capturas encima de este archivo para ver como las clasifica el detector.
rem Por defecto las trata como capturas de la ventana del juego (fase "stream").
cd /d "%~dp0.."
if "%~1"=="" (
  echo Arrastra una carpeta con capturas encima de este archivo.
  pause
  exit /b 1
)
"ayudante\.venv\Scripts\python.exe" "ayudante\vigia.py" --clasificar "%~1"
pause
