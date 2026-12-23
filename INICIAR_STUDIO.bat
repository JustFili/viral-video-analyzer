@echo off
rem Abre Shorts Studio en su propia ventana y enciende tu voz. Al cerrar esa ventana se apaga todo.
rem No hace falta abrir VoiceStudio.
cd /d "%~dp0"
if not "%~1"=="ya" (
  start "Shorts Studio" /min cmd /c ""%~f0" ya"
  exit /b
)
rem Un archivo por cada vez: si el Studio ya esta abierto, el anterior sigue en uso y Windows no ejecutaria nada.
set "FALLO=%TEMP%\shorts-studio-error-%RANDOM%.log"
echo Shorts Studio esta abierto. Esta ventana se cierra sola al terminar.
".venv\Scripts\python.exe" -m viral_video_analyzer studio 2>"%FALLO%"
if errorlevel 1 (start "Shorts Studio no pudo abrir" cmd /k type "%FALLO%") else del "%FALLO%" 2>nul
