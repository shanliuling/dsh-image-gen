@echo off
node "%~dp0dist\cli.mjs" settings
if errorlevel 1 pause
