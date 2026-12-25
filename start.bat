@echo off
setlocal
cd /d "%~dp0"

set PORT=8080
set URL=http://localhost:%PORT%/

echo Avvio server locale OpenForge su %URL%
start "" /min python -m http.server %PORT%

set /p OPEN_BROWSER="Vuoi aprire OpenForge nel browser predefinito? (S/N): "
if /I "%OPEN_BROWSER%"=="S" (
    start "" "%URL%"
)

echo Premi CTRL+C nella finestra del server per terminare.
endlocal
