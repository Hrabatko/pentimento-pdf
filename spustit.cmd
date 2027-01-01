@echo off
rem Starts Pentimento PDF as a program directly from the project folder, without
rem installing (spec 014): builds the current version - while working in a
rem branch, the work-in-progress one, marked "(rozpracovana)" in the toolbar -
rem and opens the program window. Neither a server nor Chrome is needed.
rem Details: docs\vyvoj.md, section "Bezne spusteni".
setlocal
cd /d "%~dp0"

rem Files dragged onto this file open like from File Explorer. Without a build:
rem it would replace the files of the program that is running (spec 015).
if not "%~1"=="" if exist "%~dp0dist\index.html" goto run

echo Sestavuji aplikaci...
call npm.cmd run build >nul
if errorlevel 1 goto failed
call npm.cmd run build:electron >nul
if errorlevel 1 goto failed
rem Electron 45 downloads its binary on first use; make sure it is there.
call node -e "require('electron')" >nul
if errorlevel 1 goto failed

:run
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0." %*
exit /b 0

:failed
echo Sestaveni selhalo. Spustte "npm.cmd run build" a "npm.cmd run build:electron" a podivejte se na chybu.
pause
exit /b 1
