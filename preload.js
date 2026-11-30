// ============================================================
//  투데이 아포칼립스 — Electron preload 브리지
//  ------------------------------------------------------------
//  · PC 투명 다마고치는 이제 원격(https://seungilyoon9069.github.io/today-apocalypse/)
//    페이지를 그대로 불러와 최신 버전을 씁니다. 원격 페이지에는 Node(require)가
//    없으므로, 창 조작에 필요한 것만 이 브리지로 넘겨 줍니다.
//  · 넘기는 것은 딱 3가지입니다.
//       setIgnore(마우스 통과 여부) · focusWin(창에 포커스) · quit(종료)
//  · 파일(fs)·child_process·shell 같은 것은 절대 넘기지 않습니다.
// ============================================================
const { contextBridge, ipcRenderer } = require('electron');

const bridge = {
  setIgnore: (ignore) => { try { ipcRenderer.send('set-ignore', !!ignore); } catch (e) {} },
  focusWin: () => { try { ipcRenderer.send('focus-win'); } catch (e) {} },
  quit: () => { try { ipcRenderer.send('quit'); } catch (e) {} },
};

try {
  contextBridge.exposeInMainWorld('pickleElectron', bridge);
} catch (e) {
  // 아주 예전 Electron(contextIsolation 없이 실행)일 때만 window 로 직접 붙입니다.
  try { window.pickleElectron = bridge; } catch (e2) {}
}
