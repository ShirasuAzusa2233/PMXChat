# PMXChat ✦ 给 AI 一个会说话、会跳舞的 3D 身体

从零手写的 **PMX / VMD 虚拟角色 AI 聊天软件**：用 three.js 渲染 MMD 模型（`.pmx` / `.pmd`），播放 `.vmd` 动作，驱动表情 morph 与口型；对话端既可直连任何 **OpenAI 兼容 API**（DeepSeek / OpenAI / SiliconFlow / OpenRouter / Ollama …），也可以作为 **OneBot v11 实现端接入 AstrBot**；语音端支持 **Edge TTS / Windows SAPI / OpenAI 兼容 TTS** 朗读、**浏览器语音识别 / Whisper 兼容 ASR** 语音输入，全链路流式实时对话。

![主界面](docs/screenshots/main.png)

## 特性

- **模型**：PMX / PMD（three@0.169 `MMDLoader` + `MMDAnimationHelper`），自动居中、自动取景、材质/贴图自动加载
- **动作**：
  - **自然待机**：任何标准 MMD 模型载入后自动把 A-pose 的双臂放成自然下垂，叠加呼吸、重心轻摆、头部微动（解决换真实模型后站姿僵硬）
  - **9 个内置程序化动作**：`wave` 挥手 · `nod` 点头 · `shake` 摇头 · `bow` 鞠躬 · `clap` 鼓掌 · `jump` 蹦一下 · `dance` 摇摆舞 · `stretch` 伸懒腰 · `shy` 害羞（关键帧插值，任意模型可用，底部动作条直接点）
  - **自定义 VMD 动作库**：舞台右侧独立「🎞 动作库」侧栏，放 `assets/motions/*.vmd`，支持上传、播放、设为待机循环（↻）、删除（🗑）
  - 待机循环：不选 VMD 时只用内置自然待机；选定某个 VMD 后循环播放它并叠加自然呼吸
- **摸摸头互动**：对着角色头发**按住左键左右横拉**即可摸头——头部随鼠标左右轻摆（歪头 + 轻微转向 + 略微低头蹭手心，松手平滑回正），触发**开心表情**（`happy` → 笑い 等，摸头期间一直保持）并在鼠标处飘出 ❤ / 💕 爱心；鼠标移到头发上会变成小手光标。按住头发拖动时不会转动镜头（在其它位置拖动仍正常旋转视角）。可在设置 → 角色里开关
- **材质显示 / 隐藏**：舞台右侧「🎨 材质显示」面板列出当前模型全部材质，逐项开关（全部显示 / 全部隐藏），按模型分别记在浏览器 localStorage 里，下次载入自动恢复
- **自由镜头**：左键旋转 · 滚轮缩放 · 中键（或右键）平移 · **Shift + 鼠标中键拖动 = 视角横移/自由平移** · `W/A/S/D` 前后左右移动 · `Q/E` 下降/上升 · 按住 `Shift` 加速移动
- **语音输入设备**：输入框下方可选麦克风声源（Whisper 录音按所选设备采集），顶栏「🎤 麦克风」chip 一键开/关说话
- **表情、眼球与口型**：`[emotion:xxx]` 驱动 morph 表情（自动模糊匹配日/中/英 morph 名）；**字对口型**——按朗读文本逐字映射元音口型（あ/い/う/え/お，常见汉字按韵母归类、假名按行、英文按元音，标点/空白闭嘴停顿），每个字有独立的张口包络，并与 TTS 音频播放进度 + 实时 RMS 音量同步；TTS 关闭时也会按估算语速自动对口型；**眼球跟踪**——识别 `左目/右目`（或单根 `両目/目/eye`）骨骼，眼珠先于头部看向鼠标指针（±12° 左右 / ±8.5° 上下），带细微生理性眼颤；自动眨眼；头部跟随鼠标。角色设置里可分别开关「头部跟随鼠标」「眼球跟随鼠标」「字对口型」
- **对话（直连）**：OpenAI 兼容 `/chat/completions` SSE 流式输出；系统提示词自动写入角色名、可用动作、可用情绪与当前模型的 morph 信息
- **动作协议**：AI 回复里的 `[action:wave]`、`[emotion:happy]` 等内联标签在流式解析中被剥离（不显示、不朗读），转成动作/表情；外部程序可通过 `POST /api/action` 驱动。详见 [docs/ACTION_PROTOCOL.md](docs/ACTION_PROTOCOL.md)
- **对话（AstrBot）**：本软件作为 OneBot v11「实现端（虚拟 QQ 账号）」，通过 WebSocket 连接 AstrBot 的 aiocqhttp 反向 WS；网页里说的话作为 QQ 消息上报给 AstrBot，AstrBot 的回复进入聊天气泡、TTS 与动作解析
- **TTS**：Edge TTS（`msedge-tts`，300+ 音色）· Windows SAPI（离线）· OpenAI 兼容 TTS，支持两种接口风格并自动识别：OpenAI 风格 `POST /audio/speech`（GPT-SoVITS / CosyVoice / IndexTTS 等）与 ElevenLabs 风格 `POST /text-to-speech/{voice}?output_format=mp3`（**BreezeBlue** 等，自动带 `xi-api-key`）。自动模式下 BreezeBlue 地址 / `voc_` 音色优先走 ElevenLabs 风格，404 等自动换另一种，不再误回退成 Edge TTS；确实回退时会 toast、试听结果和 SSE 事件里标明 `fallbackFrom / fallbackReason`
- **ASR**：浏览器原生语音识别（Edge/Chrome，零配置）或 Whisper 兼容 `/audio/transcriptions`（按按钮录音上传）
- **界面**：深色玻璃拟态单页应用，SSE 实时同步，多标签页同步；设置面板 6 个标签页；模型/动作/场景文件可在界面里上传
- **开启动画**：以应用图标（渐变圆角方块 + 白色四角星）为视觉核心，星环脉冲、四角星呼吸旋转、星光游走、光泽扫过、标题逐字入场、标语渐显、进度条 + 阶段提示，退场时舞台放大虚化 + 白闪冲屏；**背景图是看板娘「PMXChat小姐（简称 PXC小姐）」**（默认模糊 14px，可在设置里 0–40px 调节），左下角带看板娘署名；**4 种风格**（星辉极光 / 液态玻璃 / 霓虹脉冲 / 极简）· **3 档时长**（约 1.6s / 3.0s / 4.6s）· **可自定义专属标语**，点击任意处可跳过，最长 8 秒自动进入。首帧前读取本地缓存，关闭开启动画时不会闪一下
- **看板娘 PMXChat小姐（PXC小姐）**：「关于」页以她的立绘为背景（模糊 8px + 玻璃卡片透出），顶部有立绘横幅和名签，并在简介里署名；原图在 `web/img/pxc.jpg`
- **液态玻璃（Liquid Glass）**：顶栏状态胶囊、图标按钮、聊天面板（会缓慢流动的极光玻璃背景）、消息气泡、输入框、空状态卡片、设置抽屉、弹窗、Toast、舞台侧栏都带半透明折射、边缘高光、内发光与流光扫过；支持开关、玻璃模糊（0–48px）、高光强度（0–0.4）实时预览
- **舞台边缘栏自定义**：右侧「动作库 / 材质显示 / 场景」栏（`#stage-dock`）可自由换装——6 套预设主题（液态玻璃 / 午夜暗金 / 霓虹脉冲 / 落日橘粉 / 薄荷青 / 纸白高对比）、左右停靠、宽度、圆角、不透明度、背景模糊、主题色、文字颜色、紧凑模式，全部实时预览、保存即持久化
- **拆包 `.blend` 导入场景**：自研零依赖 `.blend` 解析器（`server/blend.mjs`，支持 Blender 2.8–5.x 未压缩 / gzip / zstd（含多帧连续 zstd），解析 SDNA 结构体布局，提取 Object / Mesh / Material → 生成标准 GLB），**不需要安装 Blender**；导入后场景自动居中落地、按角色高度缩放并放在角色身后，可在侧栏「🌌 场景」卡片切换 / 调缩放 / 显示隐藏 / 删除，也可在「设置 → 外观」里选择当前场景
- **零后端框架**：Node 原生 `http`，无 express，不需要编译/打包

![设置面板](docs/screenshots/settings.png)

**字对口型**（真实 TTS 播放中：逐字口型 + 字幕）+ 口型特写（你→い / 好→お / 界→あ / 标点停顿）：

![字对口型](docs/screenshots/v3-tts-speaking.png)
![口型-い](docs/screenshots/v3-lip-i.png)
![口型-お](docs/screenshots/v3-lip-o.png)
![口型-あ](docs/screenshots/v3-lip-a.png)
![口型-停顿](docs/screenshots/v3-lip-pause.png)

**眼球跟踪**（固定头部与镜头，仅眼珠随鼠标转动：居中 / 向右 / 向左 / 向上）：

![眼球-居中](docs/screenshots/v3-eyes-center.png)
![眼球-向右](docs/screenshots/v3-eyes-right.png)
![眼球-向左](docs/screenshots/v3-eyes-left.png)
![眼球-向上](docs/screenshots/v3-eyes-up.png)

![角色设置-眼球跟随与字对口型开关](docs/screenshots/v3-settings.png)

**摸摸头互动**（对着头发按住左键左右横拉 → 歪头随鼠标摆动 + 开心表情 + 飘爱心）：

![摸摸头-正脸微笑+爱心](docs/screenshots/v4-pat-happy.png)
![摸摸头-右拉](docs/screenshots/v4-pat-right.png)
![摸摸头-左拉](docs/screenshots/v4-pat-left.png)
![摸摸头-常规视角](docs/screenshots/v4-pat-normal.png)
![角色设置-摸摸头开关](docs/screenshots/v4-settings.png)

**开启动画**（基于应用图标：渐变圆角方块 + 白色四角星；星辉极光 / 液态玻璃 / 霓虹脉冲 / 极简 4 种风格，支持自定义标语）：

![开启动画-星辉极光](docs/screenshots/v5-splash-aurora.png)
![开启动画-液态玻璃](docs/screenshots/v5-splash-glass.png)
![开启动画-霓虹脉冲](docs/screenshots/v5-splash-neon.png)
![开启动画-极简](docs/screenshots/v5-splash-minimal.png)

**液态玻璃 + 外观设置**（设置 → 外观：开启动画 / 液态玻璃 / 边缘栏样式 / `.blend` 场景，全部实时预览）：

![主界面-液态玻璃](docs/screenshots/v5-main-glass.png)
![设置-外观](docs/screenshots/v5-appearance.png)
![边缘栏-霓虹预设](docs/screenshots/v5-dock-neon.png)
![边缘栏-自定义左侧+紧凑](docs/screenshots/v5-dock-custom-left.png)

**拆包 `.blend` 导入场景**（真实 11.5MB `蓝砚（参考）.blend` v3.06 zstd 压缩，242 对象 / 40426 顶点 / 11191 面 → GLB 载入舞台）：

![拆包blend场景](docs/screenshots/v5-scene-blend.png)

**看板娘 PMXChat小姐（PXC小姐）**（开启动画背景图：默认模糊 14px，可调；「关于」页背景图 + 立绘横幅 + 名签署名）：

![关于页-看板娘PMXChat小姐](docs/screenshots/v6-about.png)

## 快速开始

环境要求：**Node.js ≥ 22**（用到原生 `fetch` / `WebSocket` / `FormData`；推荐 Node 22 LTS），Edge 或 Chrome 浏览器。

```bash
cd pmxchat
npm install          # 安装 three / msedge-tts（首次需要联网）
npm start            # 启动本地服务
# 浏览器打开 http://127.0.0.1:8765
```

首次启动会自动生成 `data/config.json`（默认值）并创建 `assets/models`、`assets/motions` 等目录。

> 仓库里自带一个**测试夹具**：`assets/models/_fixture/chibi.pmx`（一个块状小人，带 11 个 morph）+ 5 个动作（`待机` `wave` `nod` `jump` `dance`）。第一次打开就会自动载入它，方便先体验；放入你自己的模型后在「设置 → 角色」里切换即可（删除 `_fixture` 目录不影响使用）。重新生成夹具：`npm run fixture`。

### 三步开始对话

1. 右上角 ⚙ → **对话** → 选「直连 LLM API」，填 API Base URL、API Key、模型名（例如 DeepSeek：`https://api.deepseek.com/v1` + `deepseek-chat`），点「测试连接」→「保存设置」
2. 在右侧输入框发一句话（或点 🎤 语音输入）
3. 角色会用 TTS 朗读回复，并按照回复里的标签做表情和动作

## 放入你自己的模型与动作

### 方式 A：直接放文件（推荐）

```
assets/
  models/
    <模型名>/
      xxx.pmx 或 xxx.pmd
      贴图.png / 贴图.tga …       ← 与 pmx 同目录（保持模型作者给的相对路径）
      xxx.vmd（可选，同目录的 VMD 不会被扫描）
  motions/
    wave.vmd
    待机.vmd
    dance.vmd
```

- 放置后在「设置 → 角色」点「刷新资源」，在下拉框里选择模型（或重启服务后自动选中第一个模型）。
- 带**子目录**的模型/动作也支持；动作名就是文件名（不含 `.vmd`）。
- 模型高度不需要手动调：加载后自动按包围盒取景，「缩放」滑条可微调整体大小（默认 1，适用于标准 MMD 模型约 20 单位高）。

### 方式 B：界面里上传

- 「设置 → 角色 → 上传模型/贴图/动作文件」：选 `.pmx/.pmd/.vmd/.png/.tga/...` 单个或批量上传
- 「上传整个模型文件夹」：选择带贴图的模型文件夹（自动带上子目录里允许类型的所有文件）

### 动作与表情怎么对应

- 动作：标签里的名字 = `assets/motions` 下 `.vmd` 文件名；`GET /api/actions` 或「设置 → 关于 → 查看动作协议」可看实时列表
- 表情：情绪键（`happy` `sad` `angry` `surprised` `shy` `think` `wink`）→ 候选 morph 名映射，可在「设置 → 角色 → 情绪映射」里改 JSON。常见 MMD 模型自带的 `笑い`、`怒り`、`照れ`、`びっくり`、`まばたき`、`あ/い/う/え/お` 等默认就能匹配
- 每个模型实际识别到了哪些 morph/口型/眨眼/情绪，日志与 `/api/modelinfo` 里都会记录

## 设置面板说明

| 标签页 | 内容 |
| --- | --- |
| **对话** | 引擎：直连 LLM API / 经由 AstrBot；API Base URL、API Key、模型名、温度、最大 Token、上下文轮数、自定义人设；测试连接 |
| **语音** | 启用语音朗读；TTS 引擎与音色、语速、音调；失败回退；OpenAI 兼容 TTS 的地址/密钥/模型/音色/格式/**接口风格（自动识别 / OpenAI / ElevenLabs-BreezeBlue）**/语言代码；语音输入（浏览器识别 / Whisper 兼容 / 关闭）与 ASR 地址/密钥/模型/语言 |
| **AstrBot** | 顶部「🚀 一键接入本机 AstrBot」按钮（自动读本机配置、填参数、连接并切换对话引擎）；也可手动填反向 WS 地址（默认 `ws://127.0.0.1:6199/ws`）、Access Token、机器人 QQ 号（selfId）、用户昵称与 QQ 号、群聊模式；连接 / 断开与状态灯 |
| **角色** | 角色名；当前模型、待机动作（默认「内置自然待机」）；缩放、口型灵敏度；自动眨眼、头部跟随鼠标、**眼球跟随鼠标**、**字对口型**、**摸摸头互动**、镜头环绕、**自然待机（呼吸/微动/手臂放松）**；情绪映射 JSON；上传/刷新资源（支持直接上传 `.blend` 场景） |
| **外观** | 开启动画（开关、4 种风格、短/标准/长时长、专属标语、**背景图模糊 0–40px**、预览按钮）；液态玻璃（开关、玻璃模糊、高光强度）；舞台边缘栏样式（6 套预设、左右停靠、主题色/文字颜色、宽度、圆角、不透明度、背景模糊、紧凑模式）；3D 场景（当前场景、导入 `.blend`、缩放、显示开关）——所有外观项改动即时预览，取消/关闭恢复已保存配置 |
| **关于** | 看板娘 PMXChat小姐（PXC小姐）立绘横幅与名签、背景图；版本信息；`GET /api/actions` 实时结果（可用动作与情绪） |

API Key 等密钥只保存在本机 `data/config.json`；通过接口下发给前端时用 `__SECRET__` 哨兵代替，保存时自动还原，**不会**被回显。

## 直连 LLM API

任何兼容 OpenAI `/chat/completions`（`stream: true` SSE）的服务都行：

| 服务 | Base URL 示例 | 模型名示例 |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| SiliconFlow | `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-7B-Instruct` |
| OpenRouter | `https://openrouter.ai/api/v1` | `…` |
| Ollama（本地） | `http://127.0.0.1:11434/v1` | `qwen2.5:7b` |

本地地址（`localhost` / `127.0.0.1`）可以**不填 API Key**。服务端会把系统提示词（角色规则 + 可用动作 + 可用情绪 + 当前模型 morph 信息）和最近 `contextTurns` 轮历史一起发过去。

## 接入 AstrBot（OneBot v11 反向 WebSocket）

PMXChat 在 AstrBot 眼里就是**一个 QQ 号（OneBot v11 实现端）**：网页输入框相当于用这个 QQ 号给 AstrBot 发消息，AstrBot 的回复相当于这个 QQ 号发出的消息 —— 所以 AstrBot 的 LLM、人格、插件、记忆全部原样生效，同时回复会被 PMXChat 拿去显示、朗读、做动作。

### AstrBot 侧

1. AstrBot 管理面板 → **消息平台** → 新增 **aiocqhttp（QQ 个人号 / 反向 WebSocket）**
2. 反向 WS 主机填 `127.0.0.1`，端口填 `6199`（与 PMXChat 的默认地址一致），可自行设置 Access Token，启用并保存
3. 重启/热重载 AstrBot 使适配器生效

### PMXChat 侧（推荐：一键接入）

1. 先启动本机 AstrBot（它会在 `~/.astrbot/data/cmd_config.json` 里记下 aiocqhttp 适配器的端口与 Token）
2. 「设置 → AstrBot」→ 点 **「🔍 自动检测并连接」**：软件会读取上面的配置，自动填好 WS 地址 / Token、连接，并把「对话引擎」切到 **经由 AstrBot**；进度与结果直接显示在按钮下方
3. 直接在输入框发消息或说话即可（顶栏 chip 会显示「经由 AstrBot · AstrBot 已连接」）

手动接入（找不到配置 / AstrBot 在别的机器上时）：

1. 「设置 → AstrBot」：填 WS 地址（反向 WS 地址，注意后面带 `/ws`，如 AstrBot 配置的端口是 6100 则填 `ws://127.0.0.1:6100/ws`）与 Access Token；核对 selfId / userId / 昵称；需要群聊时填群号
2. 点「保存并连接」→ 状态灯变绿「已连接」（后端也会自动把对话引擎切到经由 AstrBot）
3. 输入框发消息：客户端向 AstrBot 上报 `message` 事件（私聊为 `text` 段，群聊自动带 `@机器人` 段），AstrBot 调 `send_private_msg` / `send_group_msg` 回来的内容进入气泡 + TTS + 动作解析
4. 也可以在 QQ 里直接给这个机器人发消息 —— 只要 AstrBot 把回复发给这个虚拟账号，页面同样会显示和朗读

已实现的 OneBot v11 动作：`send_private_msg`、`send_group_msg`、`send_msg`、`get_login_info`、`get_friend_list`、`get_group_list`、`get_group_info`、`get_group_member_list`、`get_group_member_info`、`get_stranger_info`、`get_status`、`get_version_info`、`can_send_image`、`can_send_record`、`delete_msg` 等（其余返回 `failed / 1404`）。

- 连接断开后 3 秒自动重连；每 25 秒发送一次心跳 meta_event
- 想让 AstrBot 的回复也带动作/表情：把 [docs/ACTION_PROTOCOL.md](docs/ACTION_PROTOCOL.md) 第 8 节的提示词模板加到 AstrBot 的人格设定里

## 语音（TTS / ASR）

### TTS 引擎

| 引擎 | 说明 |
| --- | --- |
| `edge`（默认） | 微软 Edge 在线 TTS，`msedge-tts` 实现，300+ 音色；「设置 → 语音」里选音色、语速、音调，点「保存并试听」可直接验证 |
| `sapi` | Windows 自带离线语音（`System.Speech`），通过 `server/scripts/sapi.ps1` 调用 `powershell.exe`，无需联网 |
| `openai` | 兼容两种风格：**OpenAI 风格** `POST {baseUrl}/audio/speech`（OpenAI TTS、GPT-SoVITS、CosyVoice、IndexTTS 等）与 **ElevenLabs / BreezeBlue 风格** `POST {baseUrl}/text-to-speech/{voice}?output_format=mp3`（请求体 `{text, model_id, language_code}`，请求头带 `Authorization: Bearer` 与 `xi-api-key`）。「接口风格」默认自动识别：地址含 `breeze.blue` 或音色以 `voc_` 开头先用 ElevenLabs 风格，否则先试 OpenAI 风格，遇 404/405/400/422 自动换另一种 |
| `off` | 关闭朗读 |

- 回复文本按句切分（遇 `。！？…` 或超过约 58 字在逗号处切），句子级流水线合成：前一句在播时后一句已在合成
- 合成结果缓存在 `assets/cache/tts/`（同一文本/音色/引擎/参数命中缓存秒出）；缓存 URL 在 `/assets/cache/tts/…`
- 「失败自动回退」开启时，主引擎失败才会尝试其它引擎兜底；回退发生时前端会 toast 警告、`/api/tts` 响应和 `tts:ready` 事件会带 `fallbackFrom`（原引擎）与 `fallbackReason`（失败原因），「保存并试听」也会标红提示 —— 不会再悄悄换成 Edge TTS
- 输入框下方可切换**麦克风声源**（`navigator.mediaDevices.enumerateDevices()` 枚举的输入设备，选择记在 localStorage，Whisper 录音按所选 `deviceId` 采集）；顶栏「🎤 麦克风」chip 是一键开/关说话开关
- 播报时：气泡高亮、舞台下方出现字幕条、口型按字幕**逐字**变化（每个字对应あ/い/う/え/お 口型并随音频进度推进，停顿标点闭嘴）；TTS 关闭时回复说完也会自动对口型约一遍；点输入框下方的「停止说话」或发送新消息会立刻打断

### 语音输入（ASR）

- **浏览器识别**（默认）：Web Speech API，Edge/Chrome 可用，零配置，说完自动填进输入框并发送
- **Whisper 兼容**：点麦克风开始录音（浏览器 MediaRecorder → webm/ogg），再点一次结束并上传到 `POST /api/asr`，由 `asr.baseUrl` 的 `/audio/transcriptions` 转写
- 浏览器不支持识别时请切到 Whisper 兼容模式

## 对外 HTTP API

所有接口都在 `http://127.0.0.1:8765` 下，JSON 进出（除上传与 SSE）。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/events` | **SSE 事件流**（`hello` / `chat:*` / `tts:*` / `avatar:action` / `astrbot:status` / `config:updated` / `chat:reset`） |
| GET | `/api/state` | 完整状态（脱敏配置、资源列表、AstrBot 状态、模型信息） |
| GET / POST | `/api/config` | 读取 / 合并保存配置（POST 为深合并 patch） |
| GET | `/api/assets` | 扫描模型、动作与场景列表（`models` / `motions` / `scenes`） |
| POST | `/api/assets/upload?dir=models\|motions&path=相对路径` | 上传文件（请求体为原始二进制） |
| POST | `/api/assets/delete` | 删除动作库里的 VMD：`{"dir":"motions","rel":"motions/xxx.vmd"}`（仅允许 motions 目录下的 `.vmd`） |
| POST | `/api/blend/import?name=文件名.blend` | **拆包 `.blend` → 场景 GLB**（请求体为 `.blend` 原始二进制，上限 1GB）；写入 `assets/scenes/<名>.glb` 与同名 `.json` 元信息，返回 `{ok, meta:{name,rel,blendVersion,stats:{objects,meshes,verts,faces,materials,lights,cameras,skipped},glbBytes,createdAt}, scene:{name,file,rel,url,…}}`；失败返回 400 `{ok:false,error}` |
| POST | `/api/scenes/delete` | 删除拆包生成的场景：`{"rel":"scenes/xxx.glb"}`（仅允许 `assets/scenes` 下的 `.glb`） |
| POST | `/api/modelinfo` | 前端回传模型解析信息（供提示词使用） |
| GET | `/api/actions` | 可用动作与情绪：`motionNames`（内置+VMD）、`builtinMotions`（内置程序化动作名与中文名）、`motions`（VMD，`source:"vmd"`）、`emotions`、`emotionsMap`、`modelInfo` |
| POST | `/api/action` | 外部驱动：`{"type":"action"\|"emotion","name":"wave"}` |
| POST | `/api/chat` | 发送一条用户消息 `{"text":"…"}`（直连模式会通过 SSE 流式返回；AstrBot 模式则上报给 AstrBot） |
| POST | `/api/chat/stop` | 打断当前回复 |
| POST | `/api/chat/reset` | 清空对话历史 |
| POST | `/api/tts` | 单独合成一句话 `{"text":"…","voice":"可选"}`；返回 `{ok,url,engine,cached?,fallbackFrom?,fallbackReason?}` |
| GET | `/api/astrbot/discover` | 自动发现本机 AstrBot（读 `~/.astrbot/data/cmd_config.json` 的 aiocqhttp 适配器并探测端口），返回 `{found,adapter,wsUrl,token,reachable,…}` |
| POST | `/api/astrbot/connect` | 连接 AstrBot，默认同时把对话引擎切到 AstrBot（body `{"switchMode":false}` 可关闭）；可空 body |
| GET | `/api/voices` | 当前引擎的可用音色（Edge / SAPI） |
| POST | `/api/asr` | 上传音频转文字（原始音频 body，`X-Audio-Mime` / `X-Audio-Name` 头） |
| POST | `/api/test/llm` | 测试 LLM 连通性（可带未保存的 `llm` 字段） |
| GET | `/api/astrbot/status` | AstrBot 连接状态 |
| POST | `/api/astrbot/connect` / `/disconnect` | 手动连接 / 断开 |

## 项目结构

```
pmxchat/
├─ server/                 Node 后端（零框架）
│  ├─ index.mjs            HTTP 服务 + 全部 API + SSE 广播 + 对话流水线
│  ├─ config.mjs           默认配置、读写、密钥脱敏、情绪默认映射
│  ├─ llm.mjs              OpenAI 兼容流式对话、系统提示词、连通性测试
│  ├─ tags.mjs             动作标签流式解析、句子切分、CQ 码清洗
│  ├─ tts.mjs              Edge / SAPI / OpenAI 兼容 TTS + 缓存 + 回退
│  ├─ asr.mjs              Whisper 兼容转写
│  ├─ astrbot.mjs          OneBot v11 实现端 WebSocket 客户端 + 本机 AstrBot 自动发现
│  ├─ motions.mjs          内置程序化动作清单（供提示词与 /api/actions 使用）
│  ├─ assets.mjs           模型/动作/场景扫描、上传、删除、路径校验、模型信息缓存
│  ├─ blend.mjs            .blend 拆包：zstd 多帧/gzip 解压、SDNA 布局、3.x/5.x 块解析、Mesh/Material 提取、GLB 导出
│  └─ scripts/sapi.ps1     Windows SAPI 合成脚本
├─ web/                    前端（无打包，原生 ES Module）
│  ├─ index.html / css/app.css / favicon.svg
│  ├─ img/pxc.jpg          看板娘 PMXChat小姐（PXC小姐）背景图（开启动画 + 关于页）
│  ├─ js/viewer.js         three.js 舞台：模型加载、VMD 动作、morph/表情/眨眼、字对口型、眼球与头部跟随、镜头、导入场景（GLTFLoader）
│  ├─ js/lipsync.js        字对口型：文本 → 逐字元音口型时间轴（汉字韵母归类 / 假名 / 英文 / 标点停顿）
│  ├─ js/audio.js          TTS 播放队列（WebAudio + 实时音量）与语音输入
│  ├─ js/main.js           SSE 事件、聊天、设置、上传、动作执行、外观运行时（开启动画 / 液态玻璃 / 边缘栏）、场景管理
│  └─ vendor/three/        从 node_modules/three@0.169.0 复制的 MMD 相关模块（含 GLTFLoader / BufferGeometryUtils）
├─ electron/               Electron 主进程与预加载（main.js + preload.cjs）
├─ build/                  打包资源：icon.ico / icon.png（npm run icon 生成）
├─ dist/                   打包输出（npm run dist，gitignore）
├─ assets/
│  ├─ models/              模型（自带 _fixture 测试夹具）
│  ├─ motions/             动作 .vmd（自带 5 个夹具动作）
│  ├─ scenes/              拆包导入的 .blend 场景（.glb + .json 元信息，运行时生成）
│  └─ cache/tts/           TTS 音频缓存
├─ data/config.json        运行时配置（首次启动自动生成，勿提交；含 `ui` 外观配置段）
├─ docs/ACTION_PROTOCOL.md 动作协议文档
├─ docs/screenshots/       各版本界面截图
├─ tests/                  node --test 单元测试（60 例）
└─ tools/
   ├─ make_fixture.mjs     生成夹具 PMX + VMD
   ├─ make_icon.mjs        生成应用图标 icon.ico / icon.png
   └─ e2e_mock.mjs         全链路联调（mock LLM + mock AstrBot + 无头 Edge）
```

### 为什么把 three 的文件复制进 `web/vendor/three/`？

只复制了 `MMDLoader` 及其依赖（`mmdparser`、`MMDAnimationHelper`、`MMDPhysics`、`CCDIKSolver`、`MMDToonShader`、`TGALoader`、`OrbitControls`、`three.module.js`），通过 `index.html` 的 importmap 映射 `three` 与 `three/addons/`。这样浏览器直接 `import` 本地文件，不需要 bundler、不依赖 CDN、离线可用。**three 版本锁定 0.169.0**（0.187 起已移除 `MMDLoader`）。

## 测试与验证

```bash
npm test                        # 单元测试：60 例（标签解析 / 句子切分 / 配置脱敏与 ui 兜底 / LLM 流式 / AstrBot 连接与自动发现 / 资产 / TTS 双风格与回退 / .blend 拆包与 GLB 导出）
```

端到端联调（需本机有 Edge，装了 devDependencies 里的 `playwright-core`）：

```bash
npm start                       # 终端 A：启动 http://127.0.0.1:8765
node tools/e2e_mock.mjs         # 终端 B：自动起 mock LLM 与 mock AstrBot，用无头 Edge 实测全链路
```

`e2e_mock.mjs` 覆盖 27 项断言：直连流式对话（标签跨分片拆分）→ 气泡剥离标签与标签徽章 → 表情/动作驱动 → TTS 合成 → 前端播放/字幕/高亮/口型 → 播报结束复位；切到 AstrBot 模式 → 反向 WS 连接 → `get_login_info`/`get_friend_list` 应答 → 私聊事件上报 → 回复驱动 TTS 与动作 → 群聊 @ 段；最后恢复原始配置。脚本会临时改写 `data/config.json` 并在结束时还原。

已实测通过的环境：Windows 11 + Node v22.23.2 + Edge 159（无头 SwiftShader 渲染下 WebGL 正常）。Edge TTS 与 Windows SAPI 两种引擎都实际合成成功过；AstrBot 用协议级 mock 验证（未连真实 AstrBot/QQ 实例），实际 AstrBot 若版本差异导致字段不同，可对照 `server/astrbot.mjs` 调整。

## 打包成 exe（Windows 便携版）

已配好 electron-builder，一条命令出单文件 exe（自带 Electron 运行时，**目标电脑无需安装 Node**）：

```bash
npm install            # 首次会下载 Electron（约 110MB）；国内网络可先设置镜像：
#   $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
#   $env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
npm run dist           # 产物：dist/PMXChat-1.0.0-portable.exe（约 100MB）
npm run dist:dir       # 只生成免压缩目录 dist/win-unpacked/PMXChat.exe，调试用、更快
```

双击 `PMXChat-1.0.0-portable.exe` 即可：自动启动内置服务并弹出应用窗口（窗口内就是同一套界面；同时浏览器访问 `http://127.0.0.1:8765` 也能用这一份实例）。

打包版的目录约定（与源码运行的区别）：

| | 源码运行 / `npm run electron` | 打包后的 exe |
| --- | --- | --- |
| 程序本体 | 项目目录 | `app.asar`（只读，含 `server/`、`web/`、内置夹具资源、`msedge-tts` 等生产依赖） |
| 配置与缓存 | 项目下 `data/`、`assets/cache/` | `%APPDATA%\PMXChat\data\`、`%APPDATA%\PMXChat\assets\cache\` |
| 模型与动作 | 项目下 `assets/models`、`assets/motions` | `%APPDATA%\PMXChat\assets\models`、`...\assets\motions`（首次启动自动放入夹具模型与动作） |

- 放自己的模型：在 exe 里「设置 → 角色」直接上传，或把文件夹放进 `%APPDATA%\PMXChat\assets\models\` 后点「刷新」
- 可用环境变量：`PMXCHAT_PORT`（换端口）、`PMXCHAT_HOME`（换数据目录，例如放到 exe 旁边做绿色版）
- 未签名 → 首次运行可能被 SmartScreen 提示「更多信息 → 仍要运行」
- 图标：`npm run icon` 重新生成 `build/icon.ico`（256×256，PNG-in-ICO，纯 Node 手写，无外部依赖）
- 只打 Windows x64；要安装版/其他平台可改 `package.json` 的 `build.win.target`（如 `nsis`）后执行 `npx electron-builder --win`
- `electron/` 里是主进程代码：`main.js` 负责准备可写目录（`PMXCHAT_HOME` → `%APPDATA%\PMXChat`）、把包内夹具资源复制过去、启动内置服务、开窗加载页面；`preload.cjs` 只暴露只读的版本信息；单实例锁，重复启动会聚焦已有窗口；端口已被占用时尝试复用已在运行的 PMXChat
- Electron 版本 35（内置 Node 22，全局 `WebSocket` / `fetch` 可用；`server/astrbot.mjs` 对旧运行时还会回退到 `ws` 包）

## 常见问题

- **端口被占用**：`PMXCHAT_PORT=9000 npm start`（或改 `data/config.json` 的 `server.port`）。
- **页面显示“未找到模型/没有模型”**：把模型文件夹放进 `assets/models/<名字>/` 后到「设置 → 角色」刷新资源并选择。
- **模型加载报错**：看浏览器控制台（F12）与服务端终端输出；贴图缺失通常仍可加载（材质会变成纯色），文件损坏/加密 PMX 则无法解析。
- **TTS 无声**：浏览器要求先有一次用户交互才允许播放音频（点发送/点按钮即可）；检查「设置 → 语音」里引擎与音色是否可用（点“保存并试听”）。
- **Edge TTS 失败**：`msedge-tts` 依赖微软在线服务，网络不通时可在设置里开启「失败自动回退」或换 `sapi` 引擎。
- **模型/动作/字体版权**：请使用你有权使用的模型与动作；本仓库自带的 `_fixture` 为程序生成，无版权问题。
- **`.blend` 拆包导入失败**：只支持**网格对象**（Object → Mesh），曲线 / 文本 / 粒子 / 骨骼姿态不会导入；如果提示“没有可导入的网格对象”，说明文件里只有相机、灯光、空物体或曲线。支持 Blender 2.8–5.x（未压缩 / gzip / zstd）。材质只取基础色与透明度（不解析着色器节点 / 贴图），复杂节点材质会显示为均匀底色
- **重启服务**：改过 `server/` 下代码后需重启 `npm start`；只改 `web/` 或配置不需要重启（静态资源不缓存）。

## 许可

MIT（仅指本项目代码；你放入的模型、动作、贴图版权归原作者所有）。