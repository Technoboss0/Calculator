@echo off
title Khedut on phone
cd /d "%~dp0"
if not exist node_modules call npm install
node phone.js
if errorlevel 1 pause
