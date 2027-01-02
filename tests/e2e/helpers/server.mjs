import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { PROJECT_ROOT } from './env.mjs'

async function canListen(port) {
  return new Promise((resolveListen) => {
    const server = createServer()
    server.unref()
    server.once('error', () => resolveListen(false))
    server.once('listening', () => {
      server.close(() => resolveListen(true))
    })
    server.listen(port, '127.0.0.1')
  })
}

export async function findFreePort(preferred, occupied = new Set()) {
  for (let port = preferred; port < preferred + 100; port += 1) {
    if (occupied.has(port)) continue
    if (await canListen(port)) return port
  }
  throw new Error(`No free port found near ${preferred}`)
}

async function waitForHttp(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  let lastError = null
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { redirect: 'manual' })
      if (res.status >= 200 && res.status < 500) return
      lastError = new Error(`HTTP ${res.status}`)
    } catch (err) {
      lastError = err
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`Server did not become ready at ${url}: ${lastError}`)
}

function killProcessTree(child) {
  if (!child || child.killed || child.exitCode !== null) return Promise.resolve()
  return new Promise((resolveKill) => {
    const done = () => resolveKill()
    child.once('exit', done)
    if (process.platform === 'win32' && child.pid) {
      const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
      })
      killer.once('exit', done)
      killer.once('error', () => {
        try { child.kill('SIGKILL') } catch {}
        done()
      })
    } else {
      try { child.kill('SIGTERM') } catch {}
      setTimeout(() => {
        try { child.kill('SIGKILL') } catch {}
        done()
      }, 2000)
    }
  })
}

function spawnPnpmOrBin(cmdArgs, env = {}) {
  const isWin = process.platform === 'win32'
  const bin = isWin ? 'cmd.exe' : 'pnpm'
  const args = isWin ? ['/c', 'pnpm', ...cmdArgs] : cmdArgs
  const child = spawn(bin, args, {
    cwd: PROJECT_ROOT,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const logs = []
  const push = (chunk) => {
    logs.push(chunk.toString())
    if (logs.length > 80) logs.shift()
  }
  child.stdout?.on('data', push)
  child.stderr?.on('data', push)
  return { child, getLogs: () => logs.join('') }
}

/**
 * 启动本地 vite preview（同源提供门户站、Sandcastle 和 /docs/）。
 */
export async function startPreviewServer() {
  const port = await findFreePort(4173)
  const origin = `http://127.0.0.1:${port}`
  const { child, getLogs } = spawnPnpmOrBin([
    'exec',
    'vite',
    'preview',
    '--config',
    'examples/vite.config.ts',
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '--strictPort',
  ])
  try {
    await waitForHttp(`${origin}/`, 30_000)
  } catch (err) {
    await killProcessTree(child)
    throw new Error(`${err.message}\n${getLogs()}`)
  }
  return {
    origin,
    docsOrigin: origin,
    close: () => killProcessTree(child),
  }
}

/**
 * 启动本地双端口开发服务（examples + docs），验证开发态交叉链接和实验页。
 */
export async function startDevServers() {
  const examplesPort = await findFreePort(5173)
  const docsPort = await findFreePort(5174, new Set([examplesPort]))
  const examplesOrigin = `http://127.0.0.1:${examplesPort}`
  const docsOrigin = `http://127.0.0.1:${docsPort}`

  const examplesProc = spawnPnpmOrBin(
    ['exec', 'vite', 'examples', '--host', '127.0.0.1', '--port', String(examplesPort), '--strictPort'],
    { VITE_TELLUX_DOCS_ORIGIN: docsOrigin }
  )
  const docsProc = spawnPnpmOrBin(
    ['exec', 'vitepress', 'dev', 'docs', '--host', '127.0.0.1', '--port', String(docsPort), '--strictPort'],
    { TELLUX_EXAMPLES_ORIGIN: examplesOrigin }
  )

  try {
    await Promise.all([
      waitForHttp(`${examplesOrigin}/`, 45_000),
      waitForHttp(`${docsOrigin}/`, 45_000),
    ])
  } catch (err) {
    await Promise.all([killProcessTree(examplesProc.child), killProcessTree(docsProc.child)])
    throw new Error(
      `${err.message}\n[examples]\n${examplesProc.getLogs()}\n[docs]\n${docsProc.getLogs()}`
    )
  }

  return {
    origin: examplesOrigin,
    docsOrigin,
    close: async () => {
      await Promise.all([killProcessTree(examplesProc.child), killProcessTree(docsProc.child)])
    },
  }
}
