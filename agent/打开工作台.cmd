@echo off
if "%~1"=="" (
  node "%~dp0dist\cli.mjs" workbench
) else (
  node "%~dp0dist\cli.mjs" workbench --workspace "%~f1"
)
if errorlevel 1 pause
