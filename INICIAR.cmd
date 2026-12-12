@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"
title BaixaMais 4.0

echo.
echo  ==============================
echo   BaixaMais 4.0 - iniciando
echo  ==============================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado. Instale o Node 20 ou mais novo: https://nodejs.org
  pause
  exit /b 1
)

rem --- 2. Dependencias (so na primeira vez) ---
if not exist "node_modules\.bin\next.cmd" (
  echo [..] Instalando dependencias ^(primeira vez, leva alguns minutos^)...
  call npm.cmd install
  if errorlevel 1 (
    echo [ERRO] npm install falhou. Verifique a internet e rode de novo.
    pause
    exit /b 1
  )
)

rem --- 3. Configuracao (completa o .env sem apagar o que ja existe) ---
call npm.cmd run setup:env -- --port=3210
if errorlevel 1 (
  echo [ERRO] Falha ao preparar o .env.
  pause
  exit /b 1
)

rem --- 4. Banco novo (so na primeira vez): cria o banco, aplica migracoes e o cadastro inicial ---
if not exist ".postgres-data\PG_VERSION" (
  echo [..] Primeira execucao: preparando o banco e conferindo o projeto ^(alguns minutos^)...
  call npm.cmd run diagnostico -- --db-local --migrar --sem-install
)

rem --- 5. Sobe o site (aplica migracoes pendentes e compila sozinho quando precisa) ---
echo.
echo [ok] Abrindo em http://localhost:3210  ^(admin: http://localhost:3210/admin^)
echo      Para parar: Ctrl+C nesta janela.
echo.
call npm.cmd run start:local
pause
