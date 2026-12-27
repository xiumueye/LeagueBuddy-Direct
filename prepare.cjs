'use strict'

const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')

const [sourcePath, outputPath] = process.argv.slice(2)
if (process.argv.length !== 4 || !sourcePath || !outputPath) {
  console.error('Usage: node prepare.cjs <original.asar> <output.asar>')
  process.exit(2)
}
const expectedSourceHash = '3AC5C2C812E8AD4C29328A696FF66351F6E5FCAA7CCAB6255A9EF88300135458'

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
    'gameBusy:!1,onLaunchWeGame:async()=>{},onChooseWeGamePath:',
    'gameBusy:!1,onLaunchWeGame:async()=>{},onLaunchLeagueClient:async()=>{},onChooseWeGamePath:',
    'renderer default context'
  )
  for (const context of [
    'gameInfo:o,gameBusy:c,onLaunchWeGame:d,onChooseWeGamePath:u',
    'gameInfo:f,gameBusy:y,onLaunchWeGame:x,onChooseWeGamePath:b',
  ]) {
    source = replaceOnce(source, context + '}=rc()', context + ',onLaunchLeagueClient:launchLeagueClient}=rc()', 'launch context')
  }

  // The shared disconnected panel and the client page use separate layouts in 1.2.0.
  source = replaceOnce(source, 'N=!h&&!m&&!x&&k.length>1,j=',
    'N=!h&&!m&&!x&&k.length>1,canLaunch=y&&!N&&!e.connected,j=', 'connection status')
  source = replaceOnce(source, 'y?s.jsxs("ol",{className:"nc-steps"', 'canLaunch?s.jsxs("ol",{className:"nc-steps"', 'connection steps visibility')
  source = replaceOnce(
    source,
    'children:v?"还没有找到 WeGame，点击下方「选择 WeGame 位置」手动指定 wegame.exe":"点击下方「启动 WeGame」，或者手动打开 WeGame"',
    'children:v?"未检测到 WeGame，可直接启动客户端或选择 WeGame 位置":"选择「直接启动客户端」或「启动 WeGame」"',
    'connection steps'
  )
  source = replaceOnce(source, '在 WeGame 中启动并登录英雄联盟，停在', '登录英雄联盟，停在', 'connection step 2')
  source = replaceOnce(source, '点击下方按钮启动 WeGame，登录英雄联盟后会自动连接。', '登录英雄联盟并进入大厅后，LeagueBuddy 会自动连接。', 'connection description')
  source = replaceOnce(source,
    'y&&v?s.jsxs("button",{className:"btn primary nc-btn",onClick:u,disabled:c,children:[c?s.jsx("span",{className:"spin"}):null," 选择 WeGame 位置"]}):y?s.jsxs("button",{className:"btn primary nc-btn",onClick:d,disabled:c,children:[c?s.jsx("span",{className:"spin"}):s.jsx(pd,{size:15})," ",c?"正在启动…":"启动 WeGame"]}):null',
    'canLaunch?s.jsxs("button",{className:"btn primary nc-btn",onClick:launchLeagueClient,disabled:c,children:[s.jsx(pd,{size:15}),"直接启动客户端"]}):null,' +
    'canLaunch?s.jsx("button",{className:"btn ghost nc-btn",onClick:v?u:d,disabled:c,children:v?"选择 WeGame 位置":"启动 WeGame"}):null',
    'connection buttons')

  source = replaceOnce(source, 'H=!!i&&!$e&&!i.connected&&!pe&&!C,ye=',
    'H=!!i&&!$e&&!i.connected&&!pe&&!C&&!(Array.isArray(i.clients)&&i.clients.length>1),ye=', 'client status')
  source = replaceOnce(source,
    'children:ye?"还没有找到 WeGame，请先选择 WeGame 的位置，再通过它启动英雄联盟。":"通过 WeGame 启动英雄联盟并登录到大厅，连上后这里会自动进入房间。"',
    'children:"可直接打开腾讯登录窗口，无需先打开 WeGame。登录并进入大厅后会自动连接。"', 'client description')
  source = replaceOnce(source,
    'ye?s.jsx("button",{type:"button",className:"lb-btn lb-btn-gold",disabled:y,onClick:b,children:y?"正在处理…":"选择 WeGame 位置"}):s.jsx("button",{type:"button",className:"lb-btn lb-btn-gold",disabled:y,onClick:x,children:y?"正在启动…":"启动客户端"})',
    's.jsxs("div",{style:{display:"flex",flexWrap:"wrap",gap:8},children:[' +
    's.jsx("button",{type:"button",className:"lb-btn lb-btn-gold",disabled:y,onClick:launchLeagueClient,children:"直接启动客户端"}),' +
    's.jsx("button",{type:"button",className:"lb-btn",disabled:y,onClick:ye?b:x,children:ye?"选择 WeGame 位置":"启动 WeGame"})]})',
    'client buttons')
  source = replaceOnce(source, '未连接时首屏可一键启动 WeGame，登录英雄联盟后自动连上。', '未连接时可直接启动客户端，也可启动 WeGame。', 'settings hint')

  const callback = `launchLeagueClient=p.useCallback(async()=>{
    if(pe)return;
    if(typeof Ce?.launchLeagueClient!=="function"){ge("客户端启动服务尚未初始化");return}
    Le(true);
    try{
      const result=await Ce.launchLeagueClient();
      ge(result?.ok?"已请求直接启动英雄联盟客户端，登录后会自动连接":result?.error||"启动英雄联盟客户端失败");
    }catch(error){ge(error?.message||"启动英雄联盟客户端失败")}finally{Le(false)}
  },[Ce,pe,ge]),`
  const next = 'Mn=p.useCallback(async()=>{if(!(!Ce||typeof Ce.chooseWeGamePath'
  source = replaceOnce(source, next, callback + next, 'renderer launch callback')
  source = replaceOnce(
    source,
    'onLaunchWeGame:ps,onChooseWeGamePath:Mn,onRefreshGameInfo:fs}),[Fe,pe,ps,Mn,fs]',
    'onLaunchWeGame:ps,onLaunchLeagueClient:launchLeagueClient,onChooseWeGamePath:Mn,onRefreshGameInfo:fs}),[Fe,pe,ps,launchLeagueClient,Mn,fs]',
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
  ['dist/assets/main-DuCZEVkP.js', patchRenderer],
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
