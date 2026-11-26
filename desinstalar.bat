@echo off
setlocal
cd /d "%~dp0"
title Desinstalar la consola
echo.
echo  Esto borra lo que instalo instalar.bat. GeForce NOW no se toca.
echo  La consola no cambia ningun ajuste de Windows, asi que no hay nada mas que deshacer.
echo.
choice /c SN /m "  Continuar"
if errorlevel 2 exit /b 0

taskkill /im electron.exe /f >nul 2>nul

if exist "node_modules" rmdir /s /q "node_modules"
if exist "ayudante\.venv" rmdir /s /q "ayudante\.venv"
if exist "%USERPROFILE%\Desktop\Consola.lnk" del "%USERPROFILE%\Desktop\Consola.lnk"
for /f "usebackq delims=" %%D in (`powershell -NoProfile -Command "[Environment]::GetFolderPath('Desktop')"`) do if exist "%%D\Consola.lnk" del "%%D\Consola.lnk"

echo.
choice /c SN /m "  Borrar tambien la cache de caratulas, favoritos y registros (carpeta datos)"
if errorlevel 2 goto fin
if exist "datos" rmdir /s /q "datos"

:fin
echo.
echo  Hecho. Para quitarlo del todo, borra esta carpeta:
echo    %~dp0
echo  ^(tus accesos directos de la carpeta "accesos" estan dentro: copialos antes si los quieres^).
echo.
pause
