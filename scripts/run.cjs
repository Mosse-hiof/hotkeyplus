/**
 * Packages the app as app.asar in Electron's resources directory and launches it.
 * This is needed because Electron 34+ doesn't provide the built-in 'electron' module
 * when loading apps from an arbitrary directory (the npm package shadows it).
 * Loading from resources/app.asar uses Electron's internal module system correctly.
 *
 * Must run as Administrator so SendInput reaches elevated game windows (UIPI).
 */
const { execSync, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Check if running as admin — required for SendInput to reach elevated game windows (UIPI)
function isAdmin() {
  try {
    execSync('net session', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

if (!isAdmin()) {
  console.error('\x1b[33m⚠ WARNING: Not running as Administrator!\x1b[0m');
  console.error('SendInput will NOT reach elevated game windows (BDO, Aion 2, etc.).');
  console.error('Run your terminal as Administrator, or right-click → "Run as administrator".\n');
}

const rootDir = path.join(__dirname, '..');
const electronDist = path.join(rootDir, 'node_modules', 'electron', 'dist');
const resourcesDir = path.join(electronDist, 'resources');
const appAsarPath = path.join(resourcesDir, 'app.asar');
const appDir = path.join(resourcesDir, 'app');

// Build the app directory structure
const appSrcDir = path.join(rootDir, 'dist-app');

console.log('Preparing app package...');

// Create dist-app with the right structure
if (fs.existsSync(appSrcDir)) fs.rmSync(appSrcDir, { recursive: true });
fs.mkdirSync(appSrcDir, { recursive: true });

// Copy dist-electron (main process code)
copyDirSync(path.join(rootDir, 'dist-electron'), path.join(appSrcDir, 'dist-electron'));

// Copy dist-renderer (UI)
const rendererDir = path.join(rootDir, 'dist-renderer');
if (fs.existsSync(rendererDir)) {
  copyDirSync(rendererDir, path.join(appSrcDir, 'dist-renderer'));
}

// Copy koffi native module
const koffiSrc = path.join(rootDir, 'node_modules', 'koffi');
const koffiDst = path.join(appSrcDir, 'node_modules', 'koffi');
fs.mkdirSync(path.join(appSrcDir, 'node_modules'), { recursive: true });
copyDirSync(koffiSrc, koffiDst);

// Create package.json for the app
const appPkg = {
  name: 'hotkeyplus',
  version: '1.0.0',
  main: 'dist-electron/main.js',
};
fs.writeFileSync(path.join(appSrcDir, 'package.json'), JSON.stringify(appPkg, null, 2));

// Remove old app.asar if exists
if (fs.existsSync(appAsarPath)) fs.unlinkSync(appAsarPath);

// Remove old app dir if exists
if (fs.existsSync(appDir)) fs.rmSync(appDir, { recursive: true });

// Copy as app directory (asar can't include native modules like koffi)
console.log('Copying app to resources/app...');
copyDirSync(appSrcDir, appDir);

console.log('Launching Electron...');
const electronExe = path.join(electronDist, 'electron.exe');

// Pass VITE_DEV_SERVER_URL if provided
const env = { ...process.env };
if (process.argv.includes('--dev')) {
  env.VITE_DEV_SERVER_URL = 'http://localhost:5173';
}

const child = spawn(electronExe, [], {
  stdio: 'inherit',
  env,
  detached: false,
});

child.on('close', (code) => {
  // Clean up
  if (fs.existsSync(appDir)) fs.rmSync(appDir, { recursive: true });
  process.exit(code || 0);
});

// Clean up on ctrl+c
process.on('SIGINT', () => {
  child.kill();
  if (fs.existsSync(appDir)) fs.rmSync(appDir, { recursive: true });
  process.exit(0);
});

function copyDirSync(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}
