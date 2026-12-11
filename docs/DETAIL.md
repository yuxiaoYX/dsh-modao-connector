# 墨刀连接器

把墨刀 AI MCP 变成一个可开关的 DSH 连接器：面板里直接看原型列表，需要用工具时才挂载。

## 位置

设置 → 「墨刀」一页（`settings.section` 的 `modao` 分区）。插件自己的页面同样带出这一页，因为本包没有独立配置。

页面内容：

- 原型列表（名称、更新时间），每条三个动作：读结构、导出 HTML、设为当前，另加「打开」；
- 顶部显示当前锚点与令牌配置状态。

面板本身走 Host 路由 `/modao-connector/*`，令牌从凭证库读，不下发到浏览器。动作期间临时挂载墨刀 MCP server，动作结束立即撤销。

产物写到当前工作区的 `.modao/`：

- `<cid>.summary.json` / `<cid>.proto.json`：原型结构摘要与原始结构
- `<cid>.html`：导出的 HTML 原型
- `current.json`：当前锚点

## 令牌

凭证名 `MODAO_TOKEN`，在 墨刀 → 头像 → 令牌设置 里创建，然后写进 DSH 凭证库（`<DSH_HOME>/.credentials.yaml` 的 `refs`）。

## 工具

挂载后模型获得 `mcp__modao__*`，按需加载：先 `mcp__modao__load_tools`，再调用 `generate`、`read_modao_skill_resource`、`import_to_proto`、`get_proto_details`、`process_proto_json`、`export_proto_to_png` 等。

未挂载时不注册任何 MCP 服务器，因此不产生 MCP 工具 schema 或目录的 token 成本。
