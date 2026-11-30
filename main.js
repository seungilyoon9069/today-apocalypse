const { app, BrowserWindow, screen, ipcMain, session, globalShortcut } = require('electron');
const fs = require('fs');
const path = require('path');

// ============================================================
//  투데이 아포칼립스 — Electron 실행기 (start.bat)
//   · 투명 창은 그대로, 게임 파일은 웹에 올린 최신본을 불러옵니다(자동 업데이트).
//       https://seungilyoon9069.github.io/today-apocalypse/?v=<시각>
//     인터넷이 안 되면 그때만 이 폴더의 index.html 로 넘어갑니다.
//   · 원격 페이지에는 Node 가 없으므로, 창 조작 3가지(마우스 통과·포커스·종료)만
//     preload.js 의 window.pickleElectron 으로 넘깁니다. (fs 등은 넘기지 않음)
//   · F5 / Ctrl+R 새로고침, I(가방) · Esc(닫기) · X(닫기) 모두 동작합니다.
// ============================================================

const REMOTE_URL = 'https://seungilyoon9069.github.io/today-apocalypse/';
const REMOTE_ORIGIN = 'https://seungilyoon9069.github.io';
const LOCAL_HTML = path.join(__dirname, 'index.html');

let win = null;
let servedLocal = false;         // 인터넷 실패로 로컬 파일을 열었는지

function focusWin() {
  try {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  } catch (e) {}
}

function loadLocal(reason) {
  if (!win || win.isDestroyed()) return;
  servedLocal = true;
  console.log('[today-apocalypse] 로컬 index.html 로 실행합니다' + (reason ? ' (' + reason + ')' : ''));
  win.loadFile(LOCAL_HTML).catch((e) => console.log('로컬 파일 열기 실패: ' + e));
}

function loadRemote() {
  if (!win || win.isDestroyed()) return;
  servedLocal = false;
  const url = REMOTE_URL + '?v=' + Date.now();          // 캐시에 남은 옛 화면 대신 새 화면
  win.loadURL(url).catch((e) => {
    // 실제 실패는 did-fail-load 가 처리합니다. (취소(ERR_ABORTED)로 끝난 경우는 그냥 넘어감)
    let cur = '';
    try { cur = win.webContents.getURL() || ''; } catch (e2) {}
    if (!servedLocal && cur.indexOf('http') !== 0) loadLocal('loadURL 실패 ' + (e && e.code ? e.code : ''));
  });
}

app.whenReady().then(() => {
  // 지도 타일(OpenStreetMap)은 Referer 없이는 막히므로 요청에 붙여 줌
  try {
    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://*.tile.openstreetmap.org/*'] }, (details, cb) => {
      details.requestHeaders['Referer'] = 'https://seungilyoon9069.github.io/';
      cb({ requestHeaders: details.requestHeaders });
    });
  } catch (e) {}

  // workArea = 작업표시줄을 뺀 화면 영역
  const monFile = path.join(app.getPath('userData'), 'monitor.json');
  const readMon = () => { try { return JSON.parse(fs.readFileSync(monFile, 'utf8')).id; } catch (e) { return null; } };
  const saveMon = (id) => { try { fs.writeFileSync(monFile, JSON.stringify({ id })); } catch (e) {} };
  const startDisp = screen.getAllDisplays().find((d) => d.id === readMon()) || screen.getPrimaryDisplay();
  const { x, y, width, height } = startDisp.workArea;

  win = new BrowserWindow({
    x, y, width, height,
    transparent: true,
    backgroundColor: '#00000000',      // 창 배경도 완전 투명 (이 값이 없으면 일부 PC·Electron 판에서 까만 판이 깔립니다)
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      // 원격 페이지를 불러오므로 Node 는 끄고, 필요한 3가지만 preload 로 넘깁니다.
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      // 게임 화면이 탭 전환으로 멈추지 않게
      backgroundThrottling: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setFocusable(true);
  // 평소에는 마우스 클릭이 뒤 창으로 통과되지만,
  // 게임 화면·창(장비창·상점·메뉴·모달)이 열려 있으면 renderer 가 set-ignore(false) 로 바꿉니다.
  win.setIgnoreMouseEvents(true, { forward: true });

  // 원격 페이지가 다른 곳으로 이동하거나 새 창을 열지 못하게 (게임은 fetch 만 씁니다)
  try {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (ev, url) => {
      const u = String(url || '');
      if (u.indexOf(REMOTE_ORIGIN) === 0 || u.indexOf('file://') === 0) return;
      ev.preventDefault();
    });
  } catch (e) {}

  // 불러오기 실패(인터넷 없음·DNS 실패 등)일 때만 이 폴더의 index.html 사용
  try {
    win.webContents.on('did-fail-load', (ev, code, desc, validatedURL, isMainFrame) => {
      if (isMainFrame === false) return;
      if (servedLocal) return;
      if (code === -3) return;                        // 사용자가 도중에 취소한 경우
      if (String(validatedURL || '').indexOf('http') !== 0) return;
      loadLocal('did-fail-load ' + code + ' ' + desc);
    });
  } catch (e) {}

  // 캐시를 비운 뒤 최신 화면을 불러옵니다 (실패해도 그냥 진행)
  try {
    session.defaultSession.clearCache()
      .catch(() => {})
      .then(() => loadRemote());
  } catch (e) { loadRemote(); }

  // 키보드: 포커스가 있을 때 F5 / Ctrl+R 새로고침을 확실히 처리
  try {
    win.webContents.on('before-input-event', (ev, input) => {
      if (input.type !== 'keyDown') return;
      const k = String(input.key || '').toLowerCase();
      if (k === 'f5' || (input.control && !input.shift && k === 'r')) {
        ev.preventDefault();
        if (servedLocal) { try { win.webContents.reload(); } catch (e) {} }
        else loadRemote();
      }
    });
  } catch (e) {}

  // 다음 모니터로 이동 (메뉴의 '모니터 이동' 버튼 또는 Ctrl+Shift+M)
  const moveMon = (dir) => {
    if (!win) return;
    const ds = screen.getAllDisplays().slice().sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
    if (ds.length < 2) return;
    const cur = screen.getDisplayMatching(win.getBounds()), i = Math.max(0, ds.findIndex((d) => d.id === cur.id));
    const nx = ds[(i + (dir === 'prev' ? ds.length - 1 : 1)) % ds.length], w = nx.workArea;
    win.setBounds({ x: w.x, y: w.y, width: w.width, height: w.height });
    win.setBounds({ x: w.x, y: w.y, width: w.width, height: w.height });   // 모니터 배율이 다를 때를 위해 두 번
    saveMon(nx.id);
  };
  ipcMain.on('move-monitor', (e, dir) => moveMon(dir));
  try { globalShortcut.register('Control+Shift+M', () => moveMon('next')); } catch (e) {}
  // 가리기 단축키: 다른 창을 보고 있어도 Ctrl+Shift+H 로 숨기기/보이기
  //  · 원격 페이지에는 ipcRenderer 가 없으므로 페이지 안의 함수(window.__stealth)를 직접 부릅니다.
  try {
    globalShortcut.register('Control+Shift+H', () => {
      if (!win || win.isDestroyed()) return;
      try { win.webContents.send('stealth'); } catch (e) {}          // 로컬(예전) 페이지용
      win.webContents.executeJavaScript('try{ if (window.__stealth) window.__stealth(); }catch(e){}').catch(() => {});
    });
  } catch (e) {}
});

app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch (e) {} });

// renderer 가 "지금은 마우스를 받아야 해 / 통과시켜" 라고 알려 주는 신호
ipcMain.on('set-ignore', (event, ignore) => {
  if (!win || win.isDestroyed()) return;
  try { win.setIgnoreMouseEvents(!!ignore, { forward: true }); } catch (e) {}
});

// 화면을 누를 때 창에 포커스를 줘서 I · Esc · Ctrl+R 같은 키가 먹게
ipcMain.on('focus-win', () => focusWin());

ipcMain.on('quit', () => app.quit());

app.on('window-all-closed', () => app.quit());
