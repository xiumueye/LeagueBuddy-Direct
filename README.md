# LeagueBuddy 直启版

从 LeagueBuddy 直接打开英雄联盟国服登录窗口，无需先打开 WeGame。登录并进入大厅后，LeagueBuddy 会自动连接。喜欢通过 WeGame 启动的玩家仍可沿用原来的方式。

**[下载 Windows x64 便携版](https://github.com/xiumueye/LeagueBuddy-Direct/releases/download/v1.1.38-direct.1/LeagueBuddy-Direct-v1.1.38-direct.1-win-x64.zip)** · [更新记录与校验文件](https://github.com/xiumueye/LeagueBuddy-Direct/releases/tag/v1.1.38-direct.1) · [使用说明](./使用说明.txt)

本项目基于 YG 的开源项目 [agarena/LeagueBuddy](https://github.com/agarena/LeagueBuddy) 进行二次开发，使用 [v1.1.38 便携版](https://github.com/agarena/LeagueBuddy/blob/e31d269fd56c80588ee12e460c76f12c46c37ce2/README.md) 作为修改基础。`direct.1` 是本仓库的二创版本标识，非原作者发布。

## 本次更新 · 2026-12-25

| 功能 | 变化 |
| --- | --- |
| 直接启动客户端 | 游戏未启动时，可在「客户端」页或「总览」等页面的未连接提示中直接打开腾讯登录程序。 |
| 自动查找与校验 | 根据安装信息和常见目录查找 `Launcher\Client.exe`，核验数字签名和签名者。校验失败时停止直启。 |
| 保留 WeGame | 仍可点击「启动 WeGame」。没有识别到路径时，可用「选择 WeGame 位置」指定 `WeGame.exe`。 |

直启仅省去打开 WeGame 的步骤，仍需正常登录和验证账号。本次修改只涉及 LeagueBuddy，不改动游戏客户端文件。

## 使用方法

适用于 Windows 10 / 11 x64，需要已安装英雄联盟国服客户端。便携包无需另装 Node.js 或 Python。

1. 从上方下载便携版 ZIP，完整解压到单独的新文件夹。GitHub 自动生成的 `Source code` 压缩包只包含本仓库的说明和脚本，不能直接运行。
2. 双击解压目录中的 `LeagueBuddy.exe`，在「客户端」页点「直接启动客户端」。Windows 请求权限时，请先核对程序和发布者。
3. 登录后进入大厅，顶栏显示召唤师名、英雄数和皮肤数即表示已连接。如果已经在大厅，直接打开 LeagueBuddy 即可。

> 原版启动器会移除解压目录内文件的网络来源标记，并以 `--no-sandbox` 启动 Electron。请只使用可信的程序包，不要解压到盘符根目录或与其他文件混放。直启时检查的是腾讯登录程序的签名，并非本二创工具的签名。

### 原版功能

- **客户端与选人**：创建房间、邀请好友、匹配、禁用和锁定英雄，查看玩家近期表现及 OP.GG 韩服梯队。
- **赛前自动化**：在房间页分别设置自动接受对局、自动开始匹配，在设置中调整延迟。
- **战绩与藏品**：查看近期战绩与单局详情，筛选、比较皮肤，保存并分享方案。
- **战利品与福利**：管理碎片、领取魄罗福利、预览蓝色精粹商品。购买和兑换会影响账号余额或物品，三合一和分解不可撤销。

### 常见问题

**找不到登录程序？** 确认游戏目录中同时有 `Launcher\Client.exe` 和 `LeagueClient\LeagueClient.exe`。可先通过 WeGame 或原有快捷方式登录。若签名校验失败，请通过可信的游戏安装渠道修复客户端。

**进了大厅仍未连接？** 若提示权限不足，点击页面中的管理员重启按钮。启动游戏和读取客户端连接信息可能分别需要授权。

**如何保留直启和个人配置？** 原项目的在线更新可能覆盖本次修改。更新前先退出程序，备份当前版本以及 `程序文件\userdata`。目录不可写时，数据保存在 `%LOCALAPPDATA%\LeagueBuddy`。请勿公开分享数据目录或日志。

## 校验与复现

便携包 SHA-256：`b98c102c063682784996608bab7329f09caa461366a33a78f7802acb86e56112`

仓库保留直启补丁和离线验证脚本，完整上游源码与提交历史见[原仓库](https://github.com/agarena/LeagueBuddy)。使用 Node.js 22 或更新版本，在本仓库目录中以原版 `程序文件\resources\app.asar` 的副本作为 `original.asar`，运行：

```powershell
node prepare.cjs original.asar direct.asar
node check.cjs original.asar direct.asar
```

脚本只接受指定的 v1.1.38 原版归档，不会覆盖已有输出。验证脚本检查归档完整性和四个修改文件，并模拟直启按钮、路径缺失及权限失败等情况，不会启动游戏。离线测试不等同于实际登录验证。

## 来源与许可

原项目代码采用 [MIT 许可证](./LICENSE)，Copyright (c) 2026 YG。直启方式参考 [League Akari](https://github.com/LeagueAkari/LeagueAkari)。第三方代码、模型、图标和数据遵循各自的许可，详见[第三方声明](./THIRD_PARTY_NOTICES.md)。

本项目与 Riot Games、腾讯无隶属或合作关系。部分功能依赖英雄联盟客户端的非公开接口，游戏更新后可能暂时不可用。
