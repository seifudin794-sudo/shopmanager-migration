// Dev Server Watchdog - Node.js based supervisor
// Restarts the Next.js dev server automatically whenever it dies

const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const PROJECT_DIR = '/home/z/my-project';
const LOG_FILE = path.join(PROJECT_DIR, 'dev.log');
const PORT = 3000;

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  fs.appendFileSync(LOG_FILE, line);
  process.stdout.write(line);
}

function killPort(port) {
  try {
    execSync(`fuser -k ${port}/tcp 2>/dev/null`, { timeout: 5000 });
  } catch {}
  try {
    const pids = execSync(`lsof -ti:${port} 2>/dev/null`, { encoding: 'utf8', timeout: 5000 }).trim();
    if (pids) {
      pids.split('\n').forEach(pid => {
        try { process.kill(parseInt(pid), 'SIGKILL'); } catch {}
      });
    }
  } catch {}
}

function waitForPortFree(port, maxWait = 10000) {
  return new Promise(resolve => {
    const start = Date.now();
    const check = () => {
      require('net').createServer().once('error', () => {
        if (Date.now() - start < maxWait) {
          setTimeout(check, 500);
        } else {
          resolve();
        }
      }).once('listening', () => {
        this.close();
        resolve();
      }).listen(port);
    };
    check();
  });
}

async function pingServer(port) {
  return new Promise(resolve => {
    const req = http.get(`http://localhost:${port}/`, { timeout: 5000 }, res => {
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

async function startServer() {
  killPort(PORT);
  
  log('Starting dev server...');
  
  const child = spawn('bun', ['run', 'dev'], {
    cwd: PROJECT_DIR,
    stdio: ['ignore', fs.openSync(LOG_FILE, 'a'), fs.openSync(LOG_FILE, 'a')],
    detached: false,
  });

  child.on('exit', (code, signal) => {
    log(`Server exited (code: ${code}, signal: ${signal}). Restarting in 3s...`);
    setTimeout(startServer, 3000);
  });

  child.on('error', (err) => {
    log(`Server error: ${err.message}. Restarting in 3s...`);
    setTimeout(startServer, 3000);
  });

  // Periodically ping to keep the server active
  const pingInterval = setInterval(async () => {
    if (child.killed || child.exitCode !== null) {
      clearInterval(pingInterval);
      return;
    }
    await pingServer(PORT);
  }, 15000);
}

// Handle signals gracefully
process.on('SIGTERM', () => {
  log('Watchdog received SIGTERM');
});

process.on('SIGINT', () => {
  log('Watchdog received SIGINT');
  process.exit(0);
});

log('=== Watchdog started ===');
startServer();
