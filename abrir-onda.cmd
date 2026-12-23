@echo off
title Onda
start "" http://localhost:4173
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0servidor.ps1" %*
