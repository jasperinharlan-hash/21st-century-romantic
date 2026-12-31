# 21世纪浪漫主义者 · 21st-Century Romantic

> 月光海面、蓝绿丝绒极光、漫天暖金天灯、千片冬雪与两只守灯小猫——基于 **Three.js + 自定义 GLSL 着色器 + 原声 Web Audio** 打造的 360° 实时交互 3D WebGL 浪漫小岛（公开展示版，全站采用虚拟诗意文案）。

✨ **在线体验 / Live Demo**：[https://blurry.melodybunny.cv/blurry/](https://blurry.melodybunny.cv/blurry/)

---

## 核心特性 · Features

- **360° 实时电影级 3D 场景**（`src/scene/world3d.js`）
  - 自定义 GLSL 蓝绿丝绒极光幕、动态天光三时辰流转（暮色初垂 → 月满中天 → 极光漫野）、实时月光海面反射与交互水波涟漪；
  - 110 盏常驻暖金孔明灯、240 片随风飘落樱花瓣、1,150 片多景深散景冬雪；
  - 6.2 秒 360° 开场环绕摇臂镜头 + 惯性阻尼自由 360° 球面环视 + 柔和自然漫游漂移；
  - HDR 选择性 `UnrealBloomPass` + `RoomEnvironment` PBR 照明 + WebGL Context Loss 自动恢复。
- **双猫实时 3D 雕塑与亲昵互动**（`src/scene/kittens.js` + `scripts/bake-kitten-meshes.mjs`）
  - 预烘焙无缝 SDF 双猫网格（启动解包 < 2ms，零运行时 MarchingCubes 卡顿）；
  - 支持轻抚呼噜、耳尖微动、**♡ 贴贴 / 抱抱 / 碰尾巴 / 亲亲** 四种实时双猫互动动画与暖光爱心粒子。
- **360° 悬浮曲面玻璃诗意卡片**（`src/scene/memoir.js` + `src/data/blurry-memoirs.js`）
  - 36 张原创虚拟冬夜诗意对话与手记卡片环绕小岛漂浮，点击任意卡片可拉近细看并随机翻阅下一张。
- **纯原声钢琴与声学交互引擎**（`src/lib/audio.js`）
  - 原生 `<audio>` 硬件流式播放 + 本地 RAM 缓存防断流，零合成电子音；
  - 真实 Yamaha C5 钢琴、音乐会竖琴与猫咪呼噜采样，实时驱动极光、天灯与海面波光呼吸。

---

## 本地运行 · Quick Start

```bash
npm install
npm run dev      # 启动本地开发服务器 (http://127.0.0.1:5173)
npm test         # 运行音频状态机单元测试 (7/7)
npm run build    # 构建生产静态产物到 dist/
```

---

## 项目结构 · Structure

```text
src/
├── index.html               # 单页入口（内联首屏骨架 + 错误恢复）
├── main.js                  # 公开展示版入口
├── melody-runtime.js        # 360° 交互导演与 HUD 绑定
├── boot.js                  # 零依赖首屏容错与手势解锁提示
├── data/
│   ├── blurry-memoirs.js    # 36 条虚拟诗意文案与全站界面文案
│   ├── kitten-meshes.js     # 预烘焙双猫低多边形无缝网格数据
│   └── bgm-envelope.js      # 离线提取的钢琴频谱包络（驱动光影呼吸）
├── lib/
│   ├── audio.js             # 原生流式 BGM + 真乐器采样触控引擎
│   └── moon.js              # 真实月相天文计算
├── scene/
│   ├── world3d.js           # Three.js + GLSL 极光/海面/樱花/雪花/天灯引擎
│   ├── kittens.js           # 双猫丝绒毛发材质与四种亲昵互动状态机
│   └── memoir.js            # 360° 悬浮曲面玻璃卡片长廊
└── styles/
    ├── critical-shell.css   # 首屏内联关键 CSS
    └── cinema.css           # 电影级磨砂玻璃 HUD 与字幕样式
```

---

## 致谢与音频许可 · Attribution

详见 [`assets-static/audio/ATTRIBUTION.txt`](assets-static/audio/ATTRIBUTION.txt)。交互乐器与环境音效均基于 CC-BY 3.0 / CC0 / Public Domain 真实采样。
