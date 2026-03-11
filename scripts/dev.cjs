const { spawn, execSync } = require('child_process');
const path = require('path');

const rootDir = path.join(__dirname, '..');

// Build electron TypeScript
console.log('Building Electron main process...');
execSync('npx tsc -p tsconfig.electron.json', { stdio: 'inherit', cwd: rootDir });

// Start Vite dev server
const vite = spawn('npx', ['vite', '--host'], {
  stdio: 'pipe',
  shell: true,
  cwd: rootDir,
});

let electronStarted = false;

vite.stdout.on('data', (data) => {
  const output = data.toString();
  process.stdout.write(output);

  if (!electronStarted && output.includes('Local:')) {
    electronStarted = true;
    console.log('\nStarting Electron...');

    const run = spawn('node', ['scripts/run.cjs', '--dev'], {
      stdio: 'inherit',
      cwd: rootDir,
    });

    run.on('close', () => {
      vite.kill();
      process.exit();
    });
  }
});

vite.stderr.on('data', (data) => {
  process.stderr.write(data);
});
