# LeagueBuddy 直启版

在 LeagueBuddy 的「客户端」页点击「直接启动客户端」，即可打开英雄联盟国服登录窗口，无需先打开 WeGame。**仍需本人登录并完成账号验证**。进入大厅后，LeagueBuddy 会自动连接。

**[下载 Windows x64 便携版](https://github.com/xiumueye/LeagueBuddy-Direct/releases/download/v1.2.0-direct.1/LeagueBuddy-Direct-v1.2.0-direct.1-win-x64.zip)** · [SHA-256 校验文件](https://github.com/xiumueye/LeagueBuddy-Direct/releases/download/v1.2.0-direct.1/LeagueBuddy-Direct-v1.2.0-direct.1-win-x64.zip.sha256) · [发布记录](https://github.com/xiumueye/LeagueBuddy-Direct/releases/tag/v1.2.0-direct.1) · [使用说明](./使用说明.txt)

原版代码来自 YG 的开源项目 [agarena/LeagueBuddy](https://github.com/agarena/LeagueBuddy)。本仓库基于其 [v1.2.0 便携版](https://github.com/agarena/LeagueBuddy/tree/v1.2.0) 进行二次开发。`direct.1` 是本仓库的修改版标识，非原作者发布。

## v1.2.0-direct.1 · 2026-12-27

**直启版改动**：将直启功能适配到 v1.2.0 的新版「客户端」页和未连接提示。游戏未启动时，可以选择以下两种方式：

- **直接启动客户端**：自动查找游戏安装目录，确认 `Launcher\Client.exe` 和 `LeagueClient\LeagueClient.exe` 同时存在。只有前者的数字签名有效且签名者为腾讯时，才请求启动该登录程序。直启功能不修改游戏文件。
- **通过 WeGame 启动**：已检测到 WeGame 时点击「启动 WeGame」；未检测到时点击「选择 WeGame 位置」，指定 `WeGame.exe`。

**原版更新**：新增「发送」页，支持预设消息和快捷键；调整房间、选人和对局界面，战绩卡按当前模式统计，并修复 OP.GG 装备方案导入问题。详见[原版更新说明](https://github.com/agarena/LeagueBuddy/blob/v1.2.0/README.md)。

## 使用方法

适用于 Windows 10 / 11 x64，需要已安装英雄联盟国服客户端。便携包无需另装 Node.js 或 Python。

1. 下载上方的便携版 ZIP，核对 SHA-256 后完整解压到单独的新文件夹。GitHub 自动生成的 `Source code` 压缩包不能直接运行。
2. 双击解压目录中的 `LeagueBuddy.exe`，保留同级的 `程序文件` 文件夹。如果已经在游戏大厅，等待自动连接即可。
3. 游戏尚未启动时，在「客户端」页点击「直接启动客户端」。若 Windows 弹出用户账户控制（UAC）窗口，请先核对程序和发布者。
4. 登录并进入大厅。「客户端」页显示房间界面后，即可选择模式或邀请好友。

> 原版启动器会尝试移除程序文件的网络来源标记，并以 `--no-sandbox` 启动 Electron。请只运行可信来源的程序包，不要解压到盘符根目录或与其他文件混放。直启时验证的是腾讯登录程序的签名，不是本工具的签名。

### 常用功能

- **客户端**：选择模式、组队匹配、禁用或锁定英雄。房间里的「自动接受」「自动开始匹配」可分别开关，延迟在设置中调整。
- **发送**：配置预设消息和快捷键。消息会实际发到游戏聊天中，请先核对内容和发送对象，不要运行来源不明的脚本。
- **战绩与皮肤**：查看近期表现和单局详情，筛选、比较皮肤，在「皮肤」页管理方案。
- **战利品、签到与蓝色精粹购买**：管理碎片、领取或兑换奖励。购买和兑换会影响账号余额或物品，三合一和分解不可撤销。

### 常见问题

**找不到登录程序？** 确认游戏目录中同时有 `Launcher\Client.exe` 和 `LeagueClient\LeagueClient.exe`。可先通过 WeGame 或原有快捷方式登录。若签名校验失败，请通过可信的游戏安装渠道修复客户端。

**进了大厅仍未连接？** 若同时运行多个客户端，请从列表中选择要连接的账号。若提示权限不足，按页面提示以管理员身份重启 LeagueBuddy。启动游戏和读取客户端连接信息可能分别需要授权。

**如何保留直启和个人配置？** 原项目的在线更新可能覆盖直启功能。请从[本仓库的发布页](https://github.com/xiumueye/LeagueBuddy-Direct/releases)获取直启版。更新前先退出程序，备份当前版本和数据目录。数据默认保存在 `程序文件\userdata`，该目录不可写时优先改用 `%LOCALAPPDATA%\LeagueBuddy`。请勿公开分享数据目录或原始日志。

## 校验与复现

**校验下载包**：在下载目录打开 PowerShell，运行以下命令。将 `Hash` 一栏与上方 `.zip.sha256` 文件中的值逐位比对；不一致时请勿运行。

```powershell
Get-FileHash .\LeagueBuddy-Direct-v1.2.0-direct.1-win-x64.zip -Algorithm SHA256
```

**复现直启补丁**：本仓库提供修改和验证脚本，完整源码及提交历史见[原仓库](https://github.com/agarena/LeagueBuddy)。按[原版发布清单](https://github.com/agarena/LeagueBuddy/blob/v1.2.0/site/api/latest.json)核对 v1.2.0 原版便携包，将其中的 `程序文件\resources\app.asar` 复制到本仓库目录并命名为 `original.asar`。使用 Node.js 22 或更新版本运行：

```powershell
node prepare.cjs original.asar direct.asar
node check.cjs original.asar direct.asar
```

`prepare.cjs` 只接受指定的原版归档，生成 `direct.asar`，不会覆盖已有输出。`check.cjs` 检查归档完整性和修改范围，离线模拟有无 WeGame、找不到游戏文件及授权失败等情况。脚本不会启动游戏，未验证真实账号登录流程。

## 来源与许可

原项目代码采用 [MIT 许可证](https://github.com/xiumueye/LeagueBuddy-Direct/blob/v1.2.0-direct.1/LICENSE)，Copyright (c) 2026 YG。直启方式参考 [League Akari](https://github.com/LeagueAkari/LeagueAkari)。本仓库修改了 LeagueBuddy 的启动逻辑、桌面端接口和未连接界面。

第三方代码、模型、图标及数据遵循各自的许可或来源条款，详见[第三方声明](https://github.com/xiumueye/LeagueBuddy-Direct/blob/v1.2.0-direct.1/THIRD_PARTY_NOTICES.md)和[数据来源声明](https://github.com/xiumueye/LeagueBuddy-Direct/blob/v1.2.0-direct.1/DATA_NOTICES.md)。便携包内的三份文件均位于 `程序文件` 目录，分发时请一并保留。

本项目与 Riot Games、腾讯无隶属或合作关系。部分功能依赖英雄联盟客户端的非公开接口，游戏更新后可能暂时不可用。
