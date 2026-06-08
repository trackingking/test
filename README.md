# Figma Tracking Plugin MVP

这是一个用于“埋点设计助手”的 Figma Plugin MVP 脚手架，包含：

- React + TypeScript + Vite 插件 UI
- Figma Sandbox 主线程入口
- UI 与 Sandbox 双向通信
- 读取当前选中元素信息
- 导出选中节点 PNG 截图
- 预留后端 Agent API 调用入口
- 将埋点方案以红框、连线和说明卡片写回 Figma 画布

## 目录结构

```text
.
├── manifest.json
├── package.json
├── vite.config.ts
├── src
│   ├── plugin
│   │   └── code.ts
│   ├── shared
│   │   └── types.ts
│   └── ui
│       ├── App.tsx
│       ├── index.html
│       ├── main.tsx
│       └── styles.css
└── scripts
    └── rename-ui-html.mjs
```

## 开发

安装依赖：

```bash
npm install
```

构建插件：

```bash
npm run build
```

构建产物会输出到 `dist/`：

- `dist/code.js`：Figma Sandbox 入口
- `dist/ui.html`：内联后的 React UI

## 在 Figma 中运行

1. 打开 Figma Desktop。
2. 选择 `Plugins -> Development -> Import plugin from manifest...`。
3. 选择仓库根目录下的 `manifest.json`。
4. 运行插件“埋点设计助手”。
5. 在画布中选择一个元素或 Frame，打开插件生成埋点方案。

## 接入后端 Agent

插件 UI 默认请求：

```text
http://localhost:3000/api/generate-tracking
```

请求体结构：

```ts
type AgentRequestPayload = {
  requirement: string;
  element: ElementInfo;
  elementTree?: ElementTreeNode;
  screenshotBase64?: string;
};
```

后端建议返回：

```ts
type AgentResponsePayload = {
  plan: TrackingPlan;
};
```

如果暂时没有后端，可以将 UI 中的“后端 Agent API”输入框清空，插件会使用本地启发式规则生成一个可编辑的 MVP 埋点方案。

> 注意：如果后端域名不是 `localhost` 或 `https://your-agent-backend.com`，需要同步更新 `manifest.json` 中的 `networkAccess.allowedDomains` 或 `networkAccess.devAllowedDomains`。
