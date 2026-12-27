'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const { createHash } = require('node:crypto')
const hash = buf => createHash('sha256').update(buf).digest('hex')

const [sourcePath, outputPath] = process.argv.slice(2)
if (process.argv.length !== 4 || !sourcePath || !outputPath) {
  console.error('Usage: node check.cjs <original.asar> <output.asar>')
  process.exit(2)
}

function inspect(file, expectedHash) {
  const data = fs.readFileSync(file)
  // Only evaluate simulation snippets from the exact, known release.
  assert.equal(hash(data), expectedHash, 'Unexpected archive SHA-256')
  const [len, size, payload, json] = [0, 4, 8, 12].map(n => data.readUInt32LE(n))
  assert.equal(len, 4)
  assert.equal(payload + 4, size)
  assert.equal(payload, 4 + ((json + 3) & ~3))
  const header = JSON.parse(data.toString('utf8', 16, 16 + json))
  const packed = new Map(), outside = new Map()
  const ranges = []
  function visit(dir, base = '') {
    for (const [key, f] of Object.entries(dir.files)) {
      const name = base + key
      if (f.files) visit(f, name + '/')
      else if (f.link || f.unpacked) outside.set(name, f)
      else {
        const pos = 12 + payload + Number(f.offset)
        const buf = data.subarray(pos, pos + f.size)
        assert.equal(buf.length, f.size)
        assert.equal(hash(buf), f.integrity.hash, name)
        const blocks = []
        for (let i = 0; i < buf.length; i += f.integrity.blockSize) blocks.push(hash(buf.subarray(i, i + f.integrity.blockSize)))
        assert.deepEqual(blocks, f.integrity.blocks, name)
        packed.set(name, buf)
        ranges.push([pos, pos + f.size])
      }
    }
  }
  visit(header)
  let end = 8 + size
  for (const [a, b] of ranges.sort(([a], [b]) => a - b)) {
    assert.equal(a, end)
    end = b
  }
  assert.equal(end, data.length)
  return { packed, outside }
}

const source = inspect(sourcePath, '3ac5c2c812e8ad4c29328a696ff66351f6e5fcaa7ccab6255a9ef88300135458')
const build = inspect(outputPath, '7b9234196307f79ce4182e6aa91861676dc3db6ed993df54f68afb692221998a')
assert.deepEqual(build.outside, source.outside)
assert.deepEqual([...build.packed.keys()], [...source.packed.keys()])
const core = 'core/game/wegame.js', main = 'electron/main.js', preload = 'electron/preload.js', ui = 'dist/assets/main-DuCZEVkP.js'
const changed = [...build.packed.keys()].filter(k => !build.packed.get(k).equals(source.packed.get(k)))
assert.deepEqual(changed.sort(), [core, main, preload, ui].sort())
const text = name => build.packed.get(name).toString('utf8')
const manifest = JSON.parse(text('package.json'))
assert.equal(manifest.version, '1.2.0')
assert.equal(manifest.main, main)
assert.ok(text('dist/index.html').includes(path.basename(ui)))

function part(s, start, end) {
  const i = s.indexOf(start), j = s.indexOf(end, i + start.length)
  assert.ok(i >= 0 && j > i, start)
  return s.slice(i, j)
}

const src = text(ui)
const provider = part(src, 'ps=p.useCallback(async()=>{if(!(!Ce||typeof Ce.launchWeGame', ';return s.jsx(Mh.Provider')
const overview = part(src, 'function oc({status:e,onElevate:t,hint:n})', 'function Fs({code:e,')
const clientContext = part(src, '{gameInfo:f,gameBusy:y,onLaunchWeGame:x', ',[g,k]=')
const disconnected = part(src, 'if(V==="disconnected"){', 'if(V==="lobby"||V==="searching"||V==="found"){')
const p = { useCallback: fn => fn, useMemo: fn => fn(), useState: v => [v, () => {}] }
const jsx = (tag, props) => ({ tag, props })
const offline = { state: 'disconnected', connected: false, clientRunning: false, elevated: true }

function render(context, status = offline) {
  const env = {
    p, s: { jsx, jsxs: jsx }, rc: () => context, pd: 'icon', _h: 'warning', Ah: 'selector',
    status, V: 'disconnected', i: status, e: {}, N: false, v: false, de() {}, P() {},
  }
  return [
    vm.runInNewContext(overview + ';oc({status,onElevate:de})', env),
    vm.runInNewContext(`(()=>{const ${clientContext};${disconnected}})()`, env),
  ].map(view => {
    const buttons = []
    let selector = false
    function walk(node) {
      if (Array.isArray(node)) return node.forEach(walk)
      if (!node?.props) return
      if (node.tag === 'button') buttons.push(node.props)
      if (node.tag === 'selector') selector = true
      walk(node.props.children)
    }
    walk(view)
    return { buttons, selector }
  })
}

function label({ children }) {
  return [children].flat().filter(v => typeof v === 'string').join('').trim()
}

const drive = 'Z:\\'
const root = path.win32.join(drive, 'WeGameApps', '英雄联盟')
const filesAt = base => [base + '\\Launcher\\Client.exe', base + '\\LeagueClient\\LeagueClient.exe']
const fakeFs = files => ({ existsSync: p => p === drive, statSync: p => ({ isFile: () => files.includes(p) }) })

function checkTarget(script, base) {
  const dir = base.replaceAll("'", "''") + '\\Launcher'
  assert.ok(script.includes(`Get-AuthenticodeSignature -LiteralPath '${dir}\\Client.exe'`))
  assert.match(script, /Get-AuthenticodeSignature.*Status -ne 'Valid'.*Tencent Technology.*throw.*Start-Process/)
  assert.ok(script.includes(`Start-Process -FilePath '${dir}\\Client.exe' -WorkingDirectory '${dir}' -Verb RunAs`))
  assert.doesNotMatch(script, /wegame\.exe|WeGameLauncher|ArgumentList/i)
}

async function simulate() {
  const calls = [], messages = [], handlers = {}, busy = [], ipc = []
  const fakeWin = { quotePowerShell: vm.runInNewContext('(' + part(text('core/win/powershell.js'), 'function quotePowerShell', 'function errorMeta') + ')') }
  const module = { exports: {} }
  vm.runInNewContext(text(core), { module, process: { env: {} }, require: name => ({ 'node:path': path.win32, 'node:fs': {}, 'node:os': {}, 'node:child_process': {}, '../win/powershell': fakeWin })[name] })
  const options = {
    fs: fakeFs(filesAt(root)), commonPaths: () => [], queryHints: async () => ({}),
    runPowerShell: async (script, opts) => { calls.push({ script, timeout: opts.timeout }); return { ok: true, stdout: '123' } },
  }
  const create = module.exports.createWeGameService
  const service = create(options)
  vm.runInNewContext(part(text(main), "handle('app:launchLeagueClient'", "handle('app:chooseWeGamePath'"), {
    weGameService: service, appendStartupLog() {}, handle: (k, fn) => { handlers[k] = fn },
  })
  let api
  vm.runInNewContext(text(preload), { require: () => ({
    contextBridge: { exposeInMainWorld: (k, v) => { assert.equal(k, 'lol'); api = v } },
    ipcRenderer: { invoke: async (k, ...args) => {
      ipc.push([k, ...args])
      if (k === 'app:chooseWeGamePath') return { ok: true, data: { canceled: true } }
      if (k === 'app:launchWeGame') return { ok: true }
      return { ok: true, data: await handlers[k](...args) }
    } },
  }) })
  assert.equal(typeof handlers['app:launchLeagueClient'], 'function')
  const game = (ok, pending = false, bridge = api) => vm.runInNewContext(`const ${provider};ki`, {
    p, Ce: bridge, pe: pending, Fe: { ok }, Ve() {}, Le: v => busy.push(v), ge: v => messages.push(v),
  })
  for (const ok of [false, true]) {
    for (const pending of [false, true]) {
      const context = game(ok, pending)
      for (const { buttons } of render(context)) {
        assert.deepEqual(buttons.map(label), ['直接启动客户端', ok ? '启动 WeGame' : '选择 WeGame 位置'])
        assert.equal(buttons[0].onClick, context.onLaunchLeagueClient)
        assert.equal(buttons[1].onClick, ok ? context.onLaunchWeGame : context.onChooseWeGamePath)
        assert.deepEqual(buttons.map(b => b.disabled), [pending, pending])
        await buttons[0].onClick()
        if (pending) {
          assert.deepEqual(ipc, [])
          assert.deepEqual(busy, [])
          continue
        }
        assert.deepEqual(ipc.splice(0), [['app:launchLeagueClient']])
        assert.deepEqual(busy.splice(0), [true, false])
        assert.match(messages.pop(), /已请求直接启动/)
        await buttons[1].onClick()
        assert.deepEqual(ipc.splice(0), [ok ? ['app:launchWeGame', undefined] : ['app:chooseWeGamePath']])
        assert.deepEqual(busy.splice(0), [true, false])
        if (ok) assert.match(messages.pop(), /已请求启动 WeGame/)
        assert.deepEqual(messages, [])
      }
    }
  }
  assert.equal(calls.length, 4)
  for (const { script, timeout } of calls.splice(0)) {
    checkTarget(script, root)
    assert.equal(timeout, 60000)
  }

  const context = game(true)
  const launch = [context.onLaunchLeagueClient, context.onLaunchWeGame, context.onChooseWeGamePath]
  for (const state of [{ state: 'connecting' }, { clientRunning: true }, { needsElevation: true },
    { clients: [{ pid: 1 }, { pid: 2 }] }, { code: 'PROCESS_PROBE_FAILED', error: 'probe failed' }]) {
    for (const { buttons, selector } of render(context, { ...offline, ...state })) {
      assert.ok(!buttons.some(b => launch.includes(b.onClick)), JSON.stringify(state))
      assert.equal(selector, !!state.clients)
      if (state.needsElevation) assert.match(label(buttons[0]), /管理员.*重启/)
      if (state.error) assert.equal(label(buttons[0]), '复制错误信息')
    }
  }
  const [, steps] = render(context, { ...offline, elevated: false })
  assert.deepEqual(steps.buttons.map(label), ['以管理员权限重启', '直接启动客户端', '启动 WeGame'])
  for (const launchLeagueClient of [async () => ({ ok: false, error: 'cancelled' }), async () => { throw new Error('cancelled') }]) {
    await game(true, false, { launchLeagueClient }).onLaunchLeagueClient()
    assert.deepEqual(messages.splice(0), ['cancelled'])
    assert.deepEqual(busy.splice(0), [true, false])
  }

  // An explicit install or a verified launcher directory takes priority over drive scanning.
  const custom = "X:\\Games O'Brien\\英雄联盟"
  const launcher = custom + '\\WeGameLauncher\\launcher.exe'
  const fs = fakeFs([...filesAt(custom), launcher, ...filesAt(root)])
  for (const hints of [{ lol: custom }, { wegameIcon: launcher }]) {
    const result = await create({ ...options, fs, queryHints: async () => hints }).launchLeagueClient()
    assert.equal(result.executablePath, filesAt(custom)[0])
    assert.equal(result.elevated, true)
    checkTarget(calls.pop().script, custom)
  }
  for (const files of [[], ...filesAt(root).map(file => [file])]) {
    await assert.rejects(create({ ...options, fs: fakeFs(files) }).launchLeagueClient(), { code: 'LEAGUE_CLIENT_NOT_FOUND' })
  }
  assert.deepEqual(calls, [])
  const denied = create({ ...options, runPowerShell: async () => ({ ok: false, stderr: 'cancelled' }) })
  await assert.rejects(denied.launchLeagueClient(), { code: 'LEAGUE_CLIENT_LAUNCH_FAILED', message: /cancelled/ })
  console.log('PASS: 1.2.0 views, busy and connection states, IPC, paths, missing files, UAC failure; no launch')
}
simulate().catch(e=>{console.error(e);process.exitCode=1})
