/* ===========================================================================
 * Flappy Bird - оффлайн приложение (Electron)
 *
 * main-процесс: создаёт окно и загружает локальный index.html (игру из script.js).
 * Сеть не используется вообще: игра полностью автономна и работает без интернета.
 * =========================================================================*/
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 460,
    height: 780,
    minWidth: 360,
    minHeight: 560,
    backgroundColor: '#10161c',
    autoHideMenuBar: true,
    useContentSize: true,
    show: false,
    title: 'Flappy Bird',
    webPreferences: {
      nodeIntegration: false,      // странице Node не нужен
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false  // не «замораживаем» рендер в фоне
    }
  });

  Menu.setApplicationMenu(null);   // вид «как у игры», без системного меню

  win.loadFile(path.join(__dirname, 'index.html'));

  // страница не должна менять заголовок окна
  win.on('page-title-updated', (e) => e.preventDefault());
  win.setTitle('Flappy Bird');

  // показываем окно только когда всё отрисовано (без белой вспышки)
  win.once('ready-to-show', () => win.show());

  // внешние ссылки (если когда-нибудь появятся) — в системный браузер
  win.webContents.setWindowOpenHandler((details) => {
    if (details && details.url) shell.openExternal(details.url);
    return { action: 'deny' };
  });

  // F11 — полноэкранный режим, Esc — выход из него
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); event.preventDefault(); }
    else if (input.key === 'Escape' && win.isFullScreen()) { win.setFullScreen(false); event.preventDefault(); }
  });

  return win;
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
