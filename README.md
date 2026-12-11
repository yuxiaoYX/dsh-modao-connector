# dsh-modao-connector

把 [墨刀](https://modao.cc) 做成 DSH 里可按需开关的连接器：看原型、读结构、导 HTML、设锚点，需要画原型时再打开墨刀工具，其余时间零 token。

## 安装

```sh
# 从 npm（发布后）
dsh plugin add dsh-modao-connector

# 或从本地目录
dsh plugin add D:\path\to\dsh-modao-connector
```

也可以在 DSH 里 **设置 → 插件 → 添加插件**，填包名或本地目录。

## 配置令牌

在 **设置 → 墨刀** 里直接粘贴令牌保存，写入 DSH 凭证库（`<DSH_HOME>/.credentials.yaml` 的 `refs.MODAO_TOKEN`），也可以继续用环境变量 / 手写凭证文件。

令牌在 墨刀 → 右上角头像 → 令牌设置 → 创建新的令牌。企业空间需要协作者及以上权限。

## 用法

| 位置 | 动作 | 结果 |
|---|---|---|
| 设置 → 墨刀 | 刷新列表 | 读取当前令牌空间的原型，不进对话上下文 |
| 每条原型 | 读结构 | 抓取原型结构存到 `.modao/<cid>.summary.json` + `.proto.json` |
| 每条原型 | 导出 HTML | 导出可离线打开的高保真 HTML 到 `.modao/<cid>.html` |
| 每条原型 | 设为当前 | 写 `.modao/current.json`，之后说“改这个”就有锚点 |
| 顶部开关 | 开启墨刀工具 | 临时把墨刀 MCP server 挂给模型（`mcp__modao__*`），30 分钟无操作自动关闭 |

面板动作直接走墨刀 HTTP 接口，不经过模型；只有「开启墨刀工具」会让模型在每轮多背约 1.5k token 的工具目录。

## 画原型的典型流程

1. 设置 → 墨刀 → 开启墨刀工具；
2. 对 Agent 说清端、页面、角色、流程、交付形式；
3. Agent 按墨刀内置规范本地生成 HTML，确认后 `import_to_proto` 导入墨刀空间；
4. 画完关掉开关（或等 30 分钟自动关）。

## 环境

- DSH Web/Desktop profile，需要 `webServer`、`credentials`、`mcpManager`（后两者可选）。
- Node 22+（用全局 `fetch`）。

## License

MIT
