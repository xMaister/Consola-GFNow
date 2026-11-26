@echo off
rem Muestra durante 10 segundos lo que el detector "ve" en pantalla.
rem Uso: abre GeForce NOW (o un juego), ejecuta esto y cambia a esa ventana.
cd /d "%~dp0.."
echo Tienes 3 segundos para poner delante GeForce NOW o el juego...
timeout /t 3 >nul
"ayudante\.venv\Scripts\python.exe" "ayudante\vigia.py" --probar
pause
