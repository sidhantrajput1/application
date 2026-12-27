import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const frontendDirectory = path.dirname(fileURLToPath(import.meta.url))
const projectDirectory = path.resolve(frontendDirectory, '..')
const port = process.env.PORT || '3000'
const sharedEnv = {
  ...process.env,
  API_PROXY_TARGET: process.env.API_PROXY_TARGET || `http://127.0.0.1:${port}`,
}

const services = [
  {
    name: 'API',
    cwd: path.join(projectDirectory, 'backend'),
    args: [path.join(projectDirectory, 'backend', 'server.js')],
  },
  {
    name: 'Frontend',
    cwd: frontendDirectory,
    args: [
      path.join(frontendDirectory, 'node_modules', 'vite', 'bin', 'vite.js'),
      '--host',
      '0.0.0.0',
      ...process.argv.slice(2),
    ],
  },
]

let stopping = false
const children = services.map(({ name, cwd, args }) => {
  const child = spawn(process.execPath, args, { cwd, env: sharedEnv, stdio: 'inherit' })

  child.on('error', (error) => {
    console.error(`${name} failed to start:`, error)
    stop(1)
  })

  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(`${name} exited unexpectedly (${signal || code}).`)
      stop(code || 1)
    }
  })

  return child
})

function stop(code, signal = 'SIGTERM') {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) {
    if (child.exitCode === null) child.kill(signal)
  }
}

process.once('SIGINT', () => stop(130, 'SIGINT'))
process.once('SIGTERM', () => stop(143, 'SIGTERM'))
