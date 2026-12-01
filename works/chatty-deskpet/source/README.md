# Chatty 桌面陪伴 · V1

一个可以放在 Windows 桌面上的独立 AI 陪伴原型。默认离线，打开后不录音、不联网调用 AI。

## 这版能做什么

- **桌面小窗 / 大窗 / 全屏**：透明浮窗、拖动顶部、可选置顶。小窗点击“展开陪伴空间”返回大窗。
- **动态半身肖像**：使用所提供角色的衍生形象，轻微呼吸、倾斜、视线方向感，以及倾听 / 思考 / 回应状态。是静态肖像的轻动作，不是骨骼 3D 模型、肢体动画或精确口型同步。
- **离线动作演示**：不启用麦克风。示例波形只是动作演示，明确标为 DEMO。
- **本机麦克风测试**：主动点击后申请麦克风，只在本机计算音量，驱动波形与动作；不录音、不上传、不生成回答。
- **可选实时语音**：已实现 OpenAI Realtime WebRTC 连接，可选 Marin / Coral / Shimmer / Cedar 内置 AI 音色。默认模型为 gpt-realtime-2.1，可在启动前用 OPENAI_REALTIME_MODEL 修改为账户可访问的 Realtime 模型。
- **即时结束**：结束按钮、Esc、退出、最小化、系统锁屏/休眠会结束语音；没有自动重连。一次最多 15 分钟。

它不是 ChatGPT dot 本身，不读取 ChatGPT 登录态、历史或记忆；不会控制电脑、读取屏幕或在后台监听。

## 在 Windows 运行

需要 Windows 10/11、Node.js **22.12 或更高版本**、正常联网以下载依赖。此交付是源代码，不是已测试的 Windows 安装包。

1. 将整个文件夹解压到本机，保留 assets/character.png。
2. 在这个文件夹打开 PowerShell：

```powershell
npm ci
npm run check
npm start
```

第一次启动 Electron 可能还要下载官方运行时，请等待完成。之后可双击 **Start-Chatty.cmd**。关闭窗口即退出，不注册开机启动，不在托盘常驻。无需管理员权限，也不要为此关闭系统安全功能。

若 Electron 下载曾中断，可在项目文件夹运行 `npx install-electron --no` 再启动。请仅从 Node.js 官网和 npm 官方源安装依赖。

### 不安装 Electron，只预览界面

```powershell
npm run preview
```

打开 http://127.0.0.1:4173 。这只是网页外观预览，不具备原生透明窗口、置顶、麦克风或实时语音。Ctrl+C 停止本地预览服务。

## 开启真正的实时语音（可选）

**没有 API 密钥也能完整使用离线形象。我们没有为你开通付费服务，也没有进行真实 API 调用。**

实时语音需要你自己的 OpenAI API 访问权限及可用额度。它使用 API 账户计费，不复用 ChatGPT 登录会话；使用前在 API 控制台确认可用模型、价格及预算。

1. 已完成 `npm ci` 后，在项目文件夹运行：

```powershell
.\Start-Voice.ps1
```

2. 在本机出现的隐藏输入提示中输入自己的 API 密钥。密钥只为本次启动临时放入进程环境，不写入源代码、偏好文件或聊天界面。**不要把真实密钥发到聊天里。**
3. 在“音色与设置”中选择音色，阅读并勾选音频发送与 API 计费说明，点“保存并返回”。
4. 点“开启实时语音”，允许系统麦克风访问。界面只有在服务器会话、WebRTC 和事件通道均确认后才显示“已连接”。
5. 说话后自动回应；对方说话时可以插话。点“结束”或按 Esc 立即关闭麦克风和连接。

若系统执行策略不允许运行 PowerShell 脚本，不要为了此原型放宽系统策略。也可以在现有安全的本机启动环境中提供 OPENAI_API_KEY 后运行 `npm start`。密钥不能保证在进程内存中加密；请只在你信任的电脑上使用。

音色可以下次连接时更换；当前会话不切换音色。不含声音克隆。实时音频发送到 OpenAI，数据处理适用其 API 政策。本程序不持久化录音和聊天文字；聊天仅在当前窗口内存中展示，偏好保存在 Electron 用户数据目录的 preferences.json，且只包含窗口模式、置顶、动作开关、音色、音量。

## 快捷操作

| 操作 | 结果 |
| --- | --- |
| 拖动顶部 Chatty 标题栏 | 移动透明窗口 |
| ◇ | 置顶开关 |
| ▣ | 桌面小窗 |
| ⛶ | 全屏 / 返回大窗 |
| Esc | 结束语音、关闭设置弹窗、退出全屏 |
| − | 最小化，并结束语音 |
| × | 完全退出，并释放麦克风 |

透明窗口中角色周围仍属于窗口区域，不做鼠标穿透，避免无法点回控制栏。此版不是壁纸/桌面宿主嵌入。Windows 的透明、缩放、多屏与声音行为仍需在目标电脑验收。

## 验证与已知范围

`npm run check` 执行 JavaScript 语法检查和离线单元测试：偏好白名单、窗口边界、GA 会话格式、SDP 验证、固定服务端点、错误脱敏、默认不录音、拒绝权限、重复开始/停止、取消后晚到的麦克风、失败清理、真正连接判定。

`scripts/ui-smoke.js` 是基于 Playwright 的网页外观与交互冒烟测试；先启动 `npm run preview`，再执行 `node scripts/ui-smoke.js`。默认 Chromium 路径是 Linux 的 /usr/bin/chromium，其他系统通过 CHROMIUM_PATH 指定已安装的 Chromium/Chrome。截图输出到 qa/。

以下不能用离线测试替代：Windows 原生透明窗口与全屏、多显示器、系统麦克风权限、真实声卡、实际网络连通性、API 模型权限、声音质量与费用。没有提供未经验证的“已完成真人语音”承诺。V1 仅做小幅肖像动作，不能改变姿势、眨眼或精准对嘴。

## 代码与安全边界

- Electron：关闭 Node 集成、启用 context isolation / sandbox / web security，阻止页面导航、新窗口、webview、摄像头和屏幕捕获。
- preload 仅公开指定方法，不暴露通用 IPC、文件系统或 shell；主进程校验窗口与顶层 frame。
- API 密钥只由主进程使用，前端只收到“是否配置”布尔值及 SDP。不会记录服务方原始错误或密钥。
- 请求目标固定为 https://api.openai.com/v1/realtime/calls，不接受自定义上传地址，不跟随重定向。
- 前端使用 textContent 展示文字；不执行模型工具或输出代码。
- 开启语音前必须手动点击；结束、错误、取消与窗口退出均清理媒体轨道。设置中的计费知情勾选不会跨启动保存。
- 本地预览服务器只绑定 127.0.0.1，并只允许预定的静态文件。

## 官方接口依据

实现按 2026-11-23 查阅的官方 GA Realtime 文档编写，使用 SDP unified interface：

- [WebRTC 连接](https://developers.openai.com/api/docs/guides/voice-webrtc?voice-api=realtime)
- [实时会话与内置音色](https://developers.openai.com/api/docs/guides/realtime-conversations)
- [Create call API](https://developers.openai.com/api/reference/resources/realtime/subresources/calls/methods/create)

本项目没有官方产品关联声明。角色图片来源与衍生制作说明见 assets/ 中的说明（若附有）。
