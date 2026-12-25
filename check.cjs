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

const source = inspect(sourcePath, 'ea28cb4eb13a45a7c5e19560c8000a8e320a3a5b9a373634ffef005c9f814691')
const build = inspect(outputPath, 'e91a79e901cba7c5e56f9965bd2ace6f756572d34a5d608c5ce075f70f92e2ec')
assert.deepEqual(build.outside, source.outside)
assert.deepEqual([...build.packed.keys()], [...source.packed.keys()])
const core = 'core/game/wegame.js', main = 'electron/main.js', preload = 'electron/preload.js', ui = 'dist/assets/main-CNdxH83d.js'
const changed = [...build.packed.keys()].filter(k => !build.packed.get(k).equals(source.packed.get(k)))
assert.deepEqual(changed.sort(), [core, main, preload, ui].sort())
const text = name => build.packed.get(name).toString('utf8')
assert.equal(JSON.parse(text('package.json')).main, main)
assert.ok(text('dist/index.html').includes(path.basename(ui)))

function part(s, start, end) {
  const i = s.indexOf(start), j = s.indexOf(end, i + start.length)
  assert.ok(i >= 0 && j > i, start)
  return s.slice(i, j)
}

async function simulate() {
  const calls = [], messages = [], handlers = {}, busy = []
  const drive = 'Z:\\'
  const root = path.win32.join(drive, 'WeGameApps', '英雄联盟')
  const fakeWin = { quotePowerShell: vm.runInNewContext('(' + part(text('core/win/powershell.js'), 'function quotePowerShell', 'function runPowerShell') + ')') }
  const module = { exports: {} }
  vm.runInNewContext(text(core), { module, process: { env: {} }, require: name => ({ 'node:path': path.win32, 'node:fs': {}, 'node:os': {}, 'node:child_process': {}, '../win/powershell': fakeWin })[name] })
  const options = {
    fs: { existsSync: p => p === drive, statSync: p => ({ isFile: () => [root+'\\Launcher\\Client.exe', root+'\\LeagueClient\\LeagueClient.exe'].includes(p) }) },
    commonPaths: () => [], queryHints: async () => ({ lol: root }),
    runPowerShell: async s => { calls.push(s); return { ok: true, stdout: '123' } },
  }
  const create = module.exports.createWeGameService
  const service = create(options)
  vm.runInNewContext(part(text(main), "handle('app:launchLeagueClient'", "handle('app:chooseWeGamePath'"), {
    weGameService: service, appendStartupLog() {}, handle: (k, fn) => { handlers[k] = fn },
  })
  let api
  vm.runInNewContext(text(preload), { require: () => ({
    contextBridge: { exposeInMainWorld: (k, v) => { api = v } },
    ipcRenderer: { invoke: async k => ({ ok: true, data: await handlers[k]() }) },
  }) })
  const src = text(ui)
  const o = { useCallback: fn => fn, useMemo: fn => fn(), useState: v => [v, () => {}] }
  const context = vm.runInNewContext('const ' + part(src,'Me=o.useCallback(async()=>{if(!(!Ne||typeof Ne.launchWeGame', ';return e.jsx(nr.Provider') + ';et', {
    o, Ne: api, re: false, me: {ok:false}, Ie: v => busy.push(v), V: v => messages.push(v),
  })
  const jsx = (tag, props) => ({tag, props})
  const status = {state:'disconnected', connected:false, clientRunning:false, elevated:true}
  for (const ok of [false, true]) {
    const game = { ...context, gameInfo: {ok} }
    const env = {o, e:{jsx,jsxs:jsx}, ii:()=>game, $n:'icon', Oc:'warning', n:status, v:false, me:()=>{}, status}
    const overview = vm.runInNewContext(part(src, 'function ts({status:', 'function ') + ';ts({status})', env)
    const client = vm.runInNewContext('(()=>{const ' + part(src, '{gameInfo:u,gameBusy:p,onLaunchWeGame:h', ',[x,f]=') + ';' + part(src, 'const q=!!(n&&n.needsElevation),ce=', 'if(Oe==="lobby")') + ')()', env)
    for (const view of [overview, client]) {
      const buttons = []
      function walk(node) {
        if (Array.isArray(node)) return node.forEach(walk)
        if (!node?.props) return
        if (node.tag === 'button') buttons.push(node.props)
        walk(node.props.children)
      }
      walk(view)
      assert.equal(buttons[0].onClick, context.onLaunchLeagueClient)
      assert.equal(buttons[0].disabled, false)
      assert.equal(buttons[1].onClick, ok ? context.onLaunchWeGame : context.onChooseWeGamePath)
      await buttons[0].onClick()
    }
  }
  assert.equal(calls.length, 4)
  for (const script of calls) {
    assert.ok(script.includes("Start-Process -FilePath '" + root + "\\Launcher\\Client.exe' -WorkingDirectory '" + root + "\\Launcher' -Verb RunAs"))
    assert.match(script, /Get-AuthenticodeSignature.*Tencent Technology.*Start-Process/)
    assert.doesNotMatch(script, /wegame\.exe|WeGameLauncher|ArgumentList/i)
  }
  assert.ok(messages.length === 4 && messages.every(s => s.includes('已请求直接启动')))
  assert.deepEqual(busy, [true,false,true,false,true,false,true,false])
  await assert.rejects(create({...options, fs: {existsSync:()=>false,statSync:()=>null}}).launchLeagueClient(), {code:'LEAGUE_CLIENT_NOT_FOUND'})
  await assert.rejects(create({...options, queryHints:async()=>({}), runPowerShell:async()=>({ok:false,stderr:'cancelled'})}).launchLeagueClient(), {code:'LEAGUE_CLIENT_LAUNCH_FAILED'})
  console.log('PASS: both views with/without WeGame, bridge and target, missing files, UAC failure; no launch')
}
simulate().catch(e=>{console.error(e);process.exitCode=1})
