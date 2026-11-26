@echo off
rem Abre la consola en una ventana normal (util para pruebas). F11 cambia a pantalla completa.
cd /d "%~dp0"
start "" "node_modules\electron\dist\electron.exe" "%~dp0." --ventana
