/**
 * dsh-modao-connector — Host half.
 *
 * The Web panel is a trigger, not a catalog: each click performs one operation,
 * writes its artifact into the workspace, and returns a compact receipt.
 *
 *  - read   : get_proto_details  -> modao/<cid>.summary.json (+ raw .proto.json)
 *  - export : export_proto_to_png -> modao/<cid>-<canvas>.png
 *  - use    : writes modao/current.json so any later turn knows the anchor
 *
 * The Modao MCP server is mounted only for the duration of one operation, so a
 * session that never clicks the panel pays no MCP tool-schema tokens at all.
 */

import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const DEFAULT_ENDPOINT = 'https://modao.cc/a2-mcp/api'
const DEFAULT_CREDENTIAL = 'MODAO_TOKEN'
const ROUTE_PATH = '/modao-connector'
const CLIENT_LABEL = 'DeepSeek Harness (DSH)'
const FOLDER = '.modao'

export const name = 'dsh-modao-connector'
export const inject = ['webServer']

function parseRpcPayload(text) {
  const trimmed = text.trim()
  if (trimmed === '') throw new Error('墨刀返回空响应')
  if (trimmed.startsWith('{')) return JSON.parse(trimmed)
  const dataLines = trimmed.split(/\r?\n/).filter(line => line.startsWith('data:'))
  if (dataLines.length === 0) throw new Error('无法识别的 MCP 响应')
  return JSON.parse(dataLines[dataLines.length - 1].slice(5).trim())
}

function unwrapToolResult(payload) {
  if (payload.error) throw new Error(payload.error.message || 'MCP 错误')
  const result = payload.result
  if (!result) throw new Error('MCP 结果为空')
  if (result.structuredContent) return result.structuredContent
  const textBlock = Array.isArray(result.content)
    ? result.content.find(block => block && block.type === 'text')
    : undefined
  if (!textBlock) throw new Error('MCP 结果没有文本内容')
  try {
    return JSON.parse(textBlock.text)
  } catch {
    return { text: textBlock.text }
  }
}

async function callModao(endpoint, tokenValue, toolName, args) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'modao-token': tokenValue,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: toolName, arguments: args },
    }),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`墨刀返回 HTTP ${response.status}：${text.slice(0, 300)}`)
  return unwrapToolResult(parseRpcPayload(text))
}

/** Canvas keys are the first path segment of each proto tree key. */
function canvasKeysOf(tree) {
  if (!tree || typeof tree !== 'object') return []
  const seen = new Set()
  for (const key of Object.keys(tree)) {
    const first = key.split('/').filter(Boolean)[0]
    if (first !== undefined) seen.add(first)
  }
  return [...seen]
}

async function readJsonBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString('utf8')
  if (text === '') return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function sendJson(res, status, value) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(value))
}

export function apply(ctx) {
  const endpoint = DEFAULT_ENDPOINT
  const credentialName = DEFAULT_CREDENTIAL

  let disposeTools = null
  let autoOffTimer = null
  const TOOL_TTL_MS = 30 * 60 * 1000
  const services = { credentials: undefined, mcpManager: undefined, workingDirectory: undefined }

  for (const key of ['credentials', 'mcpManager', 'workingDirectory']) {
    ctx.inject([key], (scope) => {
      services[key] = scope[key]
      scope.effect(() => () => {
        services[key] = undefined
      })
    })
  }

  function optionalService(key) {
    if (services[key]) return services[key]
    try {
      return ctx[key]
    } catch {
      return undefined
    }
  }

  function workspaceDir() {
    const workingDirectory = optionalService('workingDirectory')
    const base = (workingDirectory && workingDirectory.defaultDirectory) || process.cwd()
    return join(base, FOLDER)
  }

  async function ensureDir(dir) {
    await mkdir(dir, { recursive: true })
    return dir
  }

  async function resolveToken() {
    const credentials = optionalService('credentials')
    if (!credentials || typeof credentials.resolve !== 'function') return undefined
    const resolved = await credentials.resolve(credentialName)
    if (resolved === undefined || resolved === null) return undefined
    return typeof resolved === 'string' ? resolved : resolved.value
  }

  async function describeToken() {
    const credentials = optionalService('credentials')
    if (!credentials || typeof credentials.describe !== 'function') return { configured: false }
    try {
      const info = await credentials.describe(credentialName)
      return {
        configured: Boolean(info && info.configured),
        masked: info && info.masked,
        source: info && info.source,
      }
    } catch {
      return { configured: false }
    }
  }

  /**
   * Mount the Modao MCP server for the model. The panel itself never needs it —
   * its actions speak raw JSON-RPC — so this only runs when the user asks for
   * the tools, and it shuts itself off after a while.
   */
  function mountTools() {
    if (typeof disposeTools === 'function') return true
    const manager = optionalService('mcpManager')
    if (!manager || typeof manager.register !== 'function') {
      throw new Error('mcp-manager 未装载，无法挂载墨刀工具')
    }
    disposeTools = manager.register('modao', {
      transport: 'streamable-http',
      url: endpoint,
      headers: { 'modao-token': '${credential:' + credentialName + '}' },
      toolLoading: 'on-demand',
      startupTimeoutMs: 30000,
      toolCallTimeoutMs: 180000,
    })
    if (autoOffTimer) clearTimeout(autoOffTimer)
    autoOffTimer = setTimeout(() => {
      autoOffTimer = null
      unmountTools()
    }, TOOL_TTL_MS)
    if (typeof autoOffTimer.unref === 'function') autoOffTimer.unref()
    return true
  }

  function unmountTools() {
    if (autoOffTimer) {
      clearTimeout(autoOffTimer)
      autoOffTimer = null
    }
    if (typeof disposeTools === 'function') {
      try {
        disposeTools()
      } catch {
        /* the registration may already be gone */
      }
    }
    disposeTools = null
  }

  function toolsMounted() {
    return typeof disposeTools === 'function'
  }

  async function loadDetails(tokenValue, projectCid) {
    const payload = await callModao(endpoint, tokenValue, 'get_proto_details', {
      project_cid: projectCid,
      client: CLIENT_LABEL,
    })
    const inner = payload && payload.json ? payload.json : payload
    return { payload, inner }
  }

  async function opRead(tokenValue, item) {
    const dir = await ensureDir(workspaceDir())
    const { payload, inner } = await loadDetails(tokenValue, item.cid)
    const canvases = canvasKeysOf(inner && inner.tree)
    const coverage = (inner && inner.coverage) || {}
    const summary = {
      projectCid: item.cid,
      projectName: item.name || payload.project_cid,
      prototypeUrl: payload.prototype_url || item.url,
      fetchedAt: new Date().toISOString(),
      rootKey: inner && inner.rootKey,
      canvases,
      nodeCount: inner && inner.tree ? Object.keys(inner.tree).length : 0,
      truncated: Boolean(coverage.truncated),
      missingNodes: Array.isArray(coverage.missingNodes) ? coverage.missingNodes.length : 0,
      displayText: payload.display_text,
      rawFile: join(FOLDER, `${item.cid}.proto.json`),
    }
    await writeFile(join(dir, `${item.cid}.summary.json`), JSON.stringify(summary, null, 2), 'utf8')
    await writeFile(join(dir, `${item.cid}.proto.json`), JSON.stringify(inner), 'utf8')
    return {
      ok: true,
      op: 'read',
      summary,
      summaryFile: join(FOLDER, `${item.cid}.summary.json`),
      text: `${summary.projectName}：${summary.canvases.length} 个画布、${summary.nodeCount} 个节点${summary.truncated ? '（已截断）' : ''}`,
    }
  }

  async function opExport(tokenValue, item) {
    const dir = await ensureDir(workspaceDir())
    const projectUrl = item.url || `https://modao.cc/proto/design/${item.cid}`
    const result = await callModao(endpoint, tokenValue, 'export_proto_to_html', {
      project_url: projectUrl,
      client: CLIENT_LABEL,
    })
    const url = result.download_url || result.url || result.downloadUrl
    if (!url) throw new Error('墨刀没有返回下载链接')
    const response = await fetch(url)
    if (!response.ok) throw new Error(`下载 HTML 失败：HTTP ${response.status}`)
    const bytes = Buffer.from(await response.arrayBuffer())
    const fileName = `${item.cid}.html`
    await writeFile(join(dir, fileName), bytes)
    return {
      ok: true,
      op: 'export',
      file: join(FOLDER, fileName),
      bytes: bytes.length,
      text: `已导出 HTML（${Math.round(bytes.length / 1024)} KB）`,
    }
  }

  async function opUse(item, sessionId) {
    const dir = await ensureDir(workspaceDir())
    const anchor = {
      projectCid: item.cid,
      projectName: item.name,
      prototypeUrl: item.url,
      sessionId: sessionId || null,
      at: new Date().toISOString(),
    }
    await writeFile(join(dir, 'current.json'), JSON.stringify(anchor, null, 2), 'utf8')
    return { ok: true, op: 'use', anchor, file: join(FOLDER, 'current.json'), text: `当前原型：${anchor.projectName}` }
  }

  async function readAnchor() {
    try {
      const text = await readFile(join(workspaceDir(), 'current.json'), 'utf8')
      return JSON.parse(text)
    } catch {
      return null
    }
  }

  async function handle(req, res) {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    const action = url.pathname === ROUTE_PATH ? '' : url.pathname.slice(ROUTE_PATH.length + 1)

    if (req.method === 'POST' && action === 'act') {
      const body = (await readJsonBody(req)) || {}
      const op = body.op
      const item = {
        cid: body.cid,
        name: body.name,
        url: body.url,
        canvasKey: body.canvasKey,
      }
      if (op === 'mount' || op === 'unmount') {
        try {
          if (op === 'mount') mountTools()
          else unmountTools()
          sendJson(res, 200, { ok: true, op, toolsMounted: toolsMounted() })
        } catch (error) {
          sendJson(res, 200, { ok: false, op, toolsMounted: toolsMounted(), error: String((error && error.message) || error) })
        }
        return
      }
      if (op === 'token' || op === 'tokenClear') {
        const credentials = optionalService('credentials')
        if (!credentials || typeof credentials.set !== 'function') {
          sendJson(res, 200, { ok: false, op, error: '凭证服务未装载' })
          return
        }
        try {
          if (op === 'token') {
            const value = String(body.value || '').trim()
            if (value === '') throw new Error('令牌为空')
            await credentials.set(credentialName, value)
          } else {
            await credentials.unset(credentialName)
          }
          sendJson(res, 200, { ok: true, op, token: await describeToken() })
        } catch (error) {
          sendJson(res, 200, { ok: false, op, error: String((error && error.message) || error) })
        }
        return
      }
      if (!item.cid) {
        sendJson(res, 400, { ok: false, error: '缺少 project_cid' })
        return
      }
      try {
        if (op === 'use') {
          sendJson(res, 200, await opUse(item, body.sessionId))
          return
        }
        if (op !== 'read' && op !== 'export') {
          sendJson(res, 400, { ok: false, error: `未知操作 ${op}` })
          return
        }
        const tokenValue = await resolveToken()
        if (!tokenValue) throw new Error(`凭证库里没有 ${credentialName}`)
        const result = op === 'read' ? await opRead(tokenValue, item) : await opExport(tokenValue, item)
        sendJson(res, 200, result)
      } catch (error) {
        sendJson(res, 200, { ok: false, op, error: String((error && error.message) || error) })
      }
      return
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && (action === '' || action === 'list')) {
      const payload = {
        ok: true,
        credential: credentialName,
        tokenConfigured: false,
        toolsMounted: toolsMounted(),
        current: await readAnchor(),
        items: [],
        error: null,
      }
      payload.token = await describeToken()
      payload.tokenConfigured = payload.token.configured
      try {
        const tokenValue = await resolveToken()
        if (!tokenValue) throw new Error(`凭证库里没有 ${credentialName}`)
        payload.tokenConfigured = true
        const result = await callModao(endpoint, tokenValue, 'list_created_prototypes', {
          client: CLIENT_LABEL,
          limit: 20,
        })
        payload.items = Array.isArray(result.items) ? result.items : []
      } catch (error) {
        payload.ok = false
        payload.error = String((error && error.message) || error)
      }
      sendJson(res, 200, payload)
      return
    }

    sendJson(res, 404, { ok: false, error: 'unknown action' })
  }

  ctx.effect(() => {
    const disposeRoute = ctx.webServer.register({
      path: ROUTE_PATH,
      kind: 'prefix',
      handler: (req, res) => {
        handle(req, res).catch((error) => {
          try {
            sendJson(res, 500, { ok: false, error: String((error && error.message) || error) })
          } catch {
            /* response already finished */
          }
        })
      },
    })
    return () => {
      disposeRoute()
      unmountTools()
    }
  })
}
