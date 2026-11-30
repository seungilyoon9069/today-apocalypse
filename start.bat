@echo off
cd /d "%~dp0"

echo Log start > log.txt

echo [1/4] Checking Node.js...
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed.
  echo Install the LTS version from https://nodejs.org and run this file again.
  pause
  exit /b
)
node -v >> log.txt 2>&1
call npm -v >> log.txt 2>&1

if not exist node_modules (
  echo [2/4] Installing files. This takes 1-3 minutes, please wait...
  call npm install >> log.txt 2>&1
)

if exist "node_modules\electron\dist\electron.exe" goto start_app

echo [3/4] Preparing Electron. This takes 1-3 minutes, please wait...
set ELECTRON_SKIP_BINARY_DOWNLOAD=

rem --- try the normal installer first
node node_modules\electron\install.js >> log.txt 2>&1
echo installer exit code: %errorlevel% >> log.txt
if exist "node_modules\electron\dist\electron.exe" if exist "node_modules\electron\path.txt" goto start_app

rem --- fallback: unzip Electron ourselves
node -e "process.stdout.write(require('./node_modules/electron/package.json').version)" > ever.txt 2>> log.txt
set /p EVER=<ever.txt
del ever.txt >nul 2>&1
echo electron version: %EVER% >> log.txt
set EZIP=electron-v%EVER%-win32-x64.zip
set EPATH=
for /r "%LOCALAPPDATA%\electron\Cache" %%f in (*win32-x64.zip) do set EPATH=%%f
if defined EPATH goto have_zip

echo Downloading Electron zip... >> log.txt
set EPATH=%TEMP%\%EZIP%
powershell -NoProfile -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/electron/electron/releases/download/v%EVER%/%EZIP%' -OutFile '%EPATH%'" >> log.txt 2>&1

:have_zip
echo zip file: %EPATH% >> log.txt
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%EPATH%' -DestinationPath 'node_modules\electron\dist' -Force" >> log.txt 2>&1
<nul set /p="electron.exe"> "node_modules\electron\path.txt"

if exist "node_modules\electron\dist\electron.exe" goto start_app

echo ===== Electron setup failed ===== >> log.txt
if exist "node_modules\electron\path.txt" (echo path.txt: exists >> log.txt) else (echo path.txt: missing >> log.txt)
if exist "node_modules\electron\dist" (echo dist folder: exists >> log.txt) else (echo dist folder: missing >> log.txt)
echo.
echo Electron setup failed. A Notepad window will open. Please send it to Claude.
notepad log.txt
exit /b

:start_app
echo [4/4] Starting the character... (keep this window open)
call npm start >> log.txt 2>&1
if errorlevel 1 (
  echo.
  echo Something went wrong. A Notepad window will open. Please send it to Claude.
  notepad log.txt
)
