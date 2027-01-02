@echo off
rem Double-click to open the Ascensus Lab editor (pictures stay on this computer). Close this window to stop it.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is needed once: install it from https://nodejs.org ^(the LTS one^), then double-click this again. & pause & exit /b 1)
node edit.mjs serve --open
pause
