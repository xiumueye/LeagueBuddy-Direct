'use strict'

const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')

const [sourcePath, outputPath] = process.argv.slice(2)
if (process.argv.length !== 4 || !sourcePath || !outputPath) {
  console.error('Usage: node prepare.cjs <original.asar> <output.asar>')
  process.exit(2)
}
const expectedSourceHash = 'EA28CB4EB13A45A7C5E19560C8000A8E320A3A5B9A373634FFEF005C9F814691'

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

function readArchive(buffer) {
  const headerLength = buffer.readUInt32LE(12)
  const dataOffset = 8 + buffer.readUInt32LE(4)
  assert.equal(buffer.readUInt32LE(0), 4)
  assert.equal(buffer.readUInt32LE(8), buffer.readUInt32LE(4) - 4)
  assert.equal(dataOffset, 16 + Math.ceil(headerLength / 4) * 4)
  const header = JSON.parse(buffer.toString('utf8', 16, 16 + headerLength))
  const entries = new Map()

  function visit(directory, prefix = '') {
    for (const [name, entry] of Object.entries(directory.files || {})) {
      const filename = prefix + name
      if (entry.files) {
        visit(entry, filename + '/')
      } else if (entry.link) {
        entries.set(filename, { entry, data: null })
      } else if (entry.unpacked) {
        entries.set(filename, { entry, data: null })
      } else {
        const start = dataOffset + Number(entry.offset)
        entries.set(filename, {
          entry,
          data: buffer.subarray(start, start + entry.size),
        })
      }
    }
  }

  visit(header)
  return { header, entries }
}

function getEntry(header, filename) {
  let current = header
  const parts = filename.split('/')
  for (const part of parts.slice(0, -1)) current = current.files[part]
  return current.files[parts.at(-1)]
}

function replaceOnce(source, before, after, label) {
  const first = source.indexOf(before)
  assert.notEqual(first, -1, `${label}: expected source text was not found`)
  assert.equal(source.indexOf(before, first + before.length), -1, `${label}: source text is ambiguous`)
  return source.slice(0, first) + after + source.slice(first + before.length)
}

function makeIntegrity(data, existing) {
  const blockSize = existing.blockSize || 4 * 1024 * 1024
  const blocks = []
  for (let offset = 0; offset < data.length; offset += blockSize) {
    blocks.push(sha256(data.subarray(offset, Math.min(offset + blockSize, data.length))))
  }
  return {
    algorithm: 'SHA256',
    hash: sha256(data),
    blockSize,
    blocks,
  }
}

function writeArchive(header, entries, replacements, output) {
  const payload = []
  let offset = 0

  function visit(directory, prefix = '') {
    for (const [name, entry] of Object.entries(directory.files || {})) {
      const filename = prefix + name
      if (entry.files) {
        visit(entry, filename + '/')
        continue
      }
      if (entry.link || entry.unpacked) continue

      const data = replacements.get(filename) || entries.get(filename).data
      assert.ok(Buffer.isBuffer(data), `missing archived content: ${filename}`)
      entry.offset = String(offset)
      entry.size = data.length
      if (entry.integrity) entry.integrity = makeIntegrity(data, entry.integrity)
      payload.push(data)
      offset += data.length
    }
  }

  visit(header)
  const json = Buffer.from(JSON.stringify(header), 'utf8')
  const paddedLength = Math.ceil(json.length / 4) * 4
  const prefix = Buffer.alloc(16 + paddedLength)
  prefix.writeUInt32LE(4, 0)
  prefix.writeUInt32LE(8 + paddedLength, 4)
  prefix.writeUInt32LE(4 + paddedLength, 8)
  prefix.writeUInt32LE(json.length, 12)
  json.copy(prefix, 16)
  fs.writeFileSync(output, Buffer.concat([prefix, ...payload]), { flag: 'wx' })
}

function patchCore(source) {
  const method = String.raw`  async function launchLeagueClient() {
    const info = await discover({ force: true })
    const roots = []
    if (info.leagueInstallPath) roots.push(path.normalize(info.leagueInstallPath))
    if (info.weGameLauncherPath) roots.push(path.dirname(path.dirname(info.weGameLauncherPath)))
    for (const drive of listDrives(fsImpl)) {
      roots.push(path.join(drive + '\\', 'WeGameApps', '英雄联盟'))
    }

    const seen = new Set()
    let target = ''
    for (const root of roots) {
      if (!/^[a-z]:[\\/]/i.test(root)) continue
      const candidate = path.join(root, 'Launcher', 'Client.exe')
      const key = candidate.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      if (isFile(fsImpl, candidate) && isFile(fsImpl, path.join(root, 'LeagueClient', 'LeagueClient.exe'))) {
        target = candidate
        break
      }
    }
    if (!target) {
      throw Object.assign(new Error('未找到英雄联盟腾讯登录程序 Launcher/Client.exe'), { code: 'LEAGUE_CLIENT_NOT_FOUND' })
    }

    log('直接启动英雄联盟腾讯登录程序: ' + target)
    try {
      await launchElevated(target, true)
    } catch (error) {
      const message = (error && error.message) || '启动英雄联盟客户端失败'
      log('启动英雄联盟客户端失败: ' + message)
      throw Object.assign(new Error(message), { code: 'LEAGUE_CLIENT_LAUNCH_FAILED' })
    }
    return { ok: true, executablePath: target, elevated: true }
  }

`
  source = replaceOnce(source, '  function spawnDetached(target) {', method + '  function spawnDetached(target) {', 'core launch method')
  source = replaceOnce(
    source,
    "  async function launchElevated(target) {\n    const workingDir = path.dirname(target)\n    const script = `$ErrorActionPreference='Stop'; $p = Start-Process",
    String.raw`  async function launchElevated(target, direct = false) {
    const workingDir = path.dirname(target)
    const label = direct ? '英雄联盟客户端' : ' WeGame'
    const verify = direct ? [
      '$sig = Get-AuthenticodeSignature -LiteralPath ' + quotePowerShell(target),
      "if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.GetNameInfo('SimpleName', $false) -ne 'Tencent Technology (Shenzhen) Company Limited') { throw '腾讯登录程序签名验证失败，已取消启动' }",
    ].join('; ') + '; ' : ''
` + "    const script = `$ErrorActionPreference='Stop'; ${verify}$p = Start-Process",
    'verify the Tencent launcher before requesting UAC'
  )
  source = replaceOnce(source, 'await runPs(script, { timeout: 15000, exec })', 'await runPs(script, { timeout: direct ? 60000 : 15000, exec })', 'UAC timeout')
  source = replaceOnce(
    source,
    "      throw new Error('无法以管理员权限启动 WeGame：' + detail.split(/\\r?\\n/)[0])",
    "      throw new Error('无法以管理员权限启动' + label + '：' + detail.split(/\\r?\\n/)[0])",
    'elevated launch error'
  )
  source = replaceOnce(source, '    discover,\n    launch,\n', '    discover,\n    launch,\n    launchLeagueClient,\n', 'core exports')
  return source
}

function patchMain(source) {
  const handler = String.raw`  handle('app:launchLeagueClient', async () => {
    if (!weGameService) throw Object.assign(new Error('客户端启动服务尚未初始化'), { code: 'LEAGUE_CLIENT_NOT_FOUND' })
    const result = await weGameService.launchLeagueClient()
    appendStartupLog('已直接启动英雄联盟腾讯登录程序: ' + result.executablePath)
    return result
  })
`
  return replaceOnce(source, "  handle('app:chooseWeGamePath', async () => {", handler + "  handle('app:chooseWeGamePath', async () => {", 'main IPC handler')
}

function patchPreload(source) {
  return replaceOnce(
    source,
    "  launchWeGame: (customPath) => ipcRenderer.invoke('app:launchWeGame', customPath),\n",
    "  launchWeGame: (customPath) => ipcRenderer.invoke('app:launchWeGame', customPath),\n  launchLeagueClient: () => ipcRenderer.invoke('app:launchLeagueClient'),\n",
    'preload API'
  )
}

function patchRenderer(source) {
  source = replaceOnce(
    source,
    'const nr=o.createContext({gameInfo:null,gameBusy:!1,onLaunchWeGame:async()=>{},onChooseWeGamePath:async()=>{},onRefreshGameInfo:async()=>{}});',
    'const nr=o.createContext({gameInfo:null,gameBusy:!1,onLaunchWeGame:async()=>{},onLaunchLeagueClient:async()=>{},onChooseWeGamePath:async()=>{},onRefreshGameInfo:async()=>{}});',
    'renderer default context'
  )
  source = replaceOnce(
    source,
    '{gameInfo:l,gameBusy:r,onLaunchWeGame:c,onChooseWeGamePath:m}=ii()',
    '{gameInfo:l,gameBusy:r,onLaunchWeGame:c,onChooseWeGamePath:m,onLaunchLeagueClient:launchLeagueClient}=ii()',
    'connection card context'
  )
  source = replaceOnce(
    source,
    'children:f?"还没有找到 WeGame，点击下方「选择 WeGame 位置」手动指定 wegame.exe":"点击下方「启动 WeGame」，或者手动打开 WeGame"',
    'children:f?"未检测到 WeGame；可直接启动客户端，或选择 WeGame 位置":"可直接启动客户端跳过 WeGame，也可启动 WeGame"',
    'connection steps'
  )
  source = replaceOnce(
    source,
    '["在 WeGame 中启动并登录英雄联盟，停在",e.jsx("b",{children:"大厅界面"})]',
    '["启动客户端并登录英雄联盟，停在",e.jsx("b",{children:"大厅界面"})]',
    'connection step 2'
  )
  source = replaceOnce(
    source,
    '点击下方按钮启动 WeGame，登录英雄联盟后会自动连接。',
    '可点击「直接启动客户端」跳过 WeGame，登录英雄联盟后会自动连接。',
    'connection description'
  )
  const oldAction = 'p?e.jsxs("button",{className:"btn primary nc-btn",onClick:c,disabled:r,children:[r?e.jsx("span",{className:"spin"}):e.jsx($n,{size:15})," ",r?"正在启动…":"启动 WeGame"]}):null,t&&t.code?'
  const newAction = 'p?e.jsxs("button",{className:"btn ghost nc-btn",onClick:c,disabled:r,children:[e.jsx($n,{size:15})," 启动 WeGame"]}):null,t&&t.code?'
  source = replaceOnce(source, oldAction, newAction, 'direct launch button')
  source = replaceOnce(source, 'children:[d&&a?e.jsx("button",{className:"btn primary nc-btn",onClick:a,children:"以管理员身份重启"})',
    'children:[p?e.jsxs("button",{className:"btn primary nc-btn",onClick:launchLeagueClient,disabled:r,children:[e.jsx($n,{size:15})," 直接启动客户端"]}):null,d&&a?e.jsx("button",{className:"btn primary nc-btn",onClick:a,children:"以管理员身份重启"})', 'overview actions')
  source = replaceOnce(source, '{gameInfo:u,gameBusy:p,onLaunchWeGame:h,onChooseWeGamePath:y}=ii()',
    '{gameInfo:u,gameBusy:p,onLaunchWeGame:h,onChooseWeGamePath:y,onLaunchLeagueClient:launchLeagueClient}=ii()', 'client context')
  source = replaceOnce(source,
    'children:Ye?"还没有找到 WeGame，请先选择 WeGame 的位置，再通过它启动英雄联盟。":"通过 WeGame 启动英雄联盟并登录到大厅，连上后这里会自动进入房间。"',
    'children:"登录英雄联盟并进入大厅后，这里会自动连接。"', 'client description')
  source = replaceOnce(source, 'e.jsx("div",{className:"cl-step-actions",children:Ye?',
    'e.jsxs("div",{className:"cl-step-actions",children:[e.jsxs("button",{type:"button",className:"cl-step-btn",disabled:p,onClick:launchLeagueClient,children:[e.jsx($n,{size:15}),"直接启动客户端"]}),Ye?', 'client direct action')
  source = replaceOnce(source, 'disabled:p,onClick:h,children:p?"正在启动…":"启动客户端"})})',
    'disabled:p,onClick:h,children:"启动 WeGame"})]})', 'client WeGame action')
  source = replaceOnce(source, '未连接时首屏可一键启动 WeGame，登录英雄联盟后自动连上。', '未连接时可直接启动客户端，也可启动 WeGame。', 'settings hint')

  const nextCallback = String.raw`},[Ne,re,V]),launchLeagueClient=o.useCallback(async()=>{if(!(!Ne||typeof Ne.launchLeagueClient!="function"||re)){Ie(!0);try{const E=await Ne.launchLeagueClient();if(E&&E.ok)V("已请求直接启动英雄联盟客户端，登录后会自动连接");else{const F=E&&E.known;V((F&&F.title?F.title+"：":"")+(E&&E.error||"启动英雄联盟客户端失败"))}}catch(E){V(E&&E.message||"启动英雄联盟客户端失败")}finally{Ie(!1)}}},[Ne,re,V]),_=o.useCallback(async()=>{if(!(!Ne||typeof Ne.chooseWeGamePath!="function"||re))`
  const oldCallback = '},[Ne,re,V]),_=o.useCallback(async()=>{if(!(!Ne||typeof Ne.chooseWeGamePath!="function"||re))'
  source = replaceOnce(source, oldCallback, nextCallback, 'renderer launch callback')
  source = replaceOnce(
    source,
    'onLaunchWeGame:Me,onChooseWeGamePath:_,onRefreshGameInfo:Pe}),[me,re,Me,_,Pe]',
    'onLaunchWeGame:Me,onLaunchLeagueClient:launchLeagueClient,onChooseWeGamePath:_,onRefreshGameInfo:Pe}),[me,re,Me,launchLeagueClient,_,Pe]',
    'renderer context provider'
  )
  return source
}

const original = fs.readFileSync(sourcePath)
const sourceHash = sha256(original).toUpperCase()
assert.equal(sourceHash, expectedSourceHash, 'LeagueBuddy app.asar changed; refusing to patch an unexpected build')

const { header, entries } = readArchive(original)
const replacements = new Map()
const files = [
  ['core/game/wegame.js', patchCore],
  ['electron/main.js', patchMain],
  ['electron/preload.js', patchPreload],
  ['dist/assets/main-CNdxH83d.js', patchRenderer],
]

for (const [filename, patch] of files) {
  const archived = entries.get(filename)
  assert.ok(archived && Buffer.isBuffer(archived.data), `missing source file: ${filename}`)
  const before = archived.data.toString('utf8')
  const after = Buffer.from(patch(before), 'utf8')
  replacements.set(filename, after)
  const entry = getEntry(header, filename)
  entry.integrity = makeIntegrity(after, entry.integrity || { blockSize: 4 * 1024 * 1024 })
}

writeArchive(header, entries, replacements, outputPath)

const rebuilt = readArchive(fs.readFileSync(outputPath))
for (const [filename, expected] of replacements) {
  const actual = rebuilt.entries.get(filename).data
  assert.deepEqual(actual, expected, `rebuilt archive content mismatch: ${filename}`)
}
