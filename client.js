window.__ModuleLoader__.load({
  id: 'dsh-modao-connector',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useState } = React

    const page = {
      display: 'flex',
      flexDirection: 'column',
      gap: '14px',
      padding: '4px 2px 24px',
      color: 'inherit',
      fontSize: '13px',
    }

    const hint = { opacity: 0.65, fontSize: '12px', lineHeight: 1.6 }

    const bar = { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }

    const button = {
      padding: '4px 10px',
      borderRadius: '7px',
      border: '1px solid rgba(127,127,127,0.45)',
      background: 'transparent',
      color: 'inherit',
      cursor: 'pointer',
      font: 'inherit',
      fontSize: '12px',
    }

    const buttonPrimary = { ...button, borderColor: 'rgba(96,165,250,0.8)' }

    const list = { display: 'flex', flexDirection: 'column', gap: '8px' }

    const row = {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      padding: '10px 12px',
      borderRadius: '10px',
      border: '1px solid rgba(127,127,127,0.25)',
    }

    const rowText = { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, flex: '1 1 auto' }

    const actions = { display: 'flex', alignItems: 'center', gap: '6px', flex: '0 0 auto' }

    const name = { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

    const receipt = {
      padding: '9px 12px',
      borderRadius: '9px',
      border: '1px dashed rgba(127,127,127,0.45)',
      fontSize: '12px',
      lineHeight: 1.6,
      wordBreak: 'break-all',
    }

    function ModaoSection() {
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [busyCid, setBusyCid] = useState(null)
      const [receiptInfo, setReceiptInfo] = useState(null)
      const [tokenDraft, setTokenDraft] = useState('')

      const load = useCallback(async () => {
        setError(null)
        try {
          const response = await fetch('/modao-connector/list', { headers: { accept: 'application/json' } })
          const payload = await response.json()
          setData(payload)
          if (!payload.ok) setError(payload.error || '读取墨刀原型列表失败')
        } catch (failure) {
          setError(String((failure && failure.message) || failure))
        }
      }, [])

      useEffect(() => {
        load()
      }, [load])

      const act = useCallback(async (item, op) => {
        setBusyCid(item.project_cid)
        setReceiptInfo(null)
        setError(null)
        try {
          const response = await fetch('/modao-connector/act', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              op,
              cid: item.project_cid,
              name: item.project_name,
              url: item.prototype_url,
            }),
          })
          const payload = await response.json()
          if (!payload.ok) {
            setError(payload.error || '操作失败')
          } else {
            setReceiptInfo({
              text: payload.text || '完成',
              file: payload.file || payload.summaryFile || null,
            })
            if (op === 'use') setData(previous => ({ ...(previous || {}), current: payload.anchor }))
          }
        } catch (failure) {
          setError(String((failure && failure.message) || failure))
        } finally {
          setBusyCid(null)
        }
      }, [])

      const toggleTools = useCallback(async () => {
        const mounted = Boolean(data && data.toolsMounted)
        setError(null)
        try {
          const response = await fetch('/modao-connector/act', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ op: mounted ? 'unmount' : 'mount' }),
          })
          const payload = await response.json()
          if (!payload.ok) setError(payload.error || '切换失败')
          setData(previous => ({ ...(previous || {}), toolsMounted: payload.toolsMounted }))
        } catch (failure) {
          setError(String((failure && failure.message) || failure))
        }
      }, [data])

      const saveToken = useCallback(async (op) => {
        setError(null)
        try {
          const response = await fetch('/modao-connector/act', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(op === 'token' ? { op, value: tokenDraft.trim() } : { op }),
          })
          const payload = await response.json()
          if (!payload.ok) {
            setError(payload.error || '令牌操作失败')
            return
          }
          setTokenDraft('')
          setData(previous => ({
            ...(previous || {}),
            token: payload.token,
            tokenConfigured: Boolean(payload.token && payload.token.configured),
          }))
          if (op === 'token') load()
        } catch (failure) {
          setError(String((failure && failure.message) || failure))
        }
      }, [tokenDraft, load])

      const items = data && Array.isArray(data.items) ? data.items : []
      const current = data && data.current ? data.current : null
      const tokenInfo = data && data.token ? data.token : { configured: false }

      return h(
        'div',
        { style: page },
        h(
          'div',
          null,
          h('div', { style: { fontWeight: 600, fontSize: '14px', marginBottom: '4px' } }, '墨刀原型'),
          h(
            'div',
            { style: hint },
            '列表直接读取你的墨刀令牌空间，不进入对话上下文。原型工具只在你点动作时临时挂载，用完立即撤销，所以不用的会话没有任何 token 开销。',
          ),
        ),
        h(
          'div',
          { style: { ...row, borderColor: 'rgba(127,127,127,0.35)' } },
          h(
            'div',
            { style: rowText },
            h('span', { style: { fontWeight: 600 } }, '墨刀令牌'),
            h(
              'span',
              { style: { ...hint, fontSize: '11px' } },
              tokenInfo.configured
                ? `已配置：${tokenInfo.masked || '****'}${tokenInfo.source ? `（来源：${tokenInfo.source}）` : ''}`
                : '未配置。墨刀 → 头像 → 令牌设置 → 创建令牌，然后粘贴到这里保存。',
            ),
          ),
          h(
            'div',
            { style: actions },
            h('input', {
              type: 'password',
              value: tokenDraft,
              placeholder: tokenInfo.configured ? '粘贴新令牌以更换' : '粘贴墨刀令牌',
              onChange: event => setTokenDraft(event.target.value),
              style: { ...button, width: '190px', fontWeight: 400, cursor: 'text' },
            }),
            h(
              'button',
              {
                type: 'button',
                style: buttonPrimary,
                disabled: tokenDraft.trim() === '',
                onClick: () => saveToken('token'),
              },
              '保存',
            ),
            tokenInfo.configured
              ? h('button', { type: 'button', style: button, onClick: () => saveToken('tokenClear') }, '清除')
              : null,
          ),
        ),
        h(
          'div',
          { style: bar },
          h('button', { type: 'button', style: button, onClick: load }, '刷新列表'),
          h(
            'button',
            {
              type: 'button',
              style: data && data.toolsMounted ? buttonPrimary : button,
              onClick: toggleTools,
              title: '开启后我才能直接调墨刀工具画/改原型；30 分钟无操作自动关闭',
            },
            data && data.toolsMounted ? '墨刀工具：已开启（点此关闭）' : '开启墨刀工具给我用',
          ),
          current
            ? h(
                'span',
                { style: hint },
                '当前：',
                h('strong', { style: { fontWeight: 600, opacity: 0.9 } }, current.projectName || current.projectCid),
              )
            : h('span', { style: hint }, '尚未设置当前原型'),
          h(
            'span',
            { style: hint },
            data && data.tokenConfigured === false ? '令牌未配置' : '令牌已配置',
          ),
        ),
        h(
          'div',
          { style: hint },
          '上面三个按钮是给我“指路”的，不走模型。只有「开启墨刀工具」这一项会让我在之后的每轮多背约 1.5k token（墨刀工具目录）——所以默认关闭，30 分钟自动关，用完点一下关掉即可。',
        ),
        error ? h('div', { style: { ...receipt, borderColor: 'crimson', color: 'crimson' } }, error) : null,
        receiptInfo
          ? h(
              'div',
              { style: receipt },
              receiptInfo.text,
              receiptInfo.file ? h('div', { style: { opacity: 0.7, marginTop: '2px' } }, receiptInfo.file) : null,
            )
          : null,
        h(
          'div',
          { style: list },
          items.length === 0
            ? h('div', { style: hint }, data === null ? '正在读取…' : '没有读到原型。确认墨刀令牌有效，或在墨刀里创建过原型。')
            : items.map(item => {
                const isCurrent = current && current.projectCid === item.project_cid
                const busy = busyCid === item.project_cid
                return h(
                  'div',
                  {
                    key: item.project_cid,
                    style: { ...row, borderColor: isCurrent ? 'rgba(96,165,250,0.85)' : undefined },
                  },
                  h(
                    'div',
                    { style: rowText },
                    h('span', { style: name }, item.project_name || item.project_cid),
                    h('span', { style: { ...hint, fontSize: '11px' } }, String(item.updated_at || '').replace('T', ' ').slice(0, 16)),
                  ),
                  h(
                    'div',
                    { style: actions },
                    h(
                      'button',
                      { type: 'button', style: buttonPrimary, disabled: busy, onClick: () => act(item, 'read') },
                      busy ? '处理中…' : '读结构',
                    ),
                    h('button', { type: 'button', style: button, disabled: busy, onClick: () => act(item, 'export') }, '导出 HTML'),
                    h(
                      'button',
                      { type: 'button', style: button, disabled: busy, onClick: () => act(item, 'use') },
                      isCurrent ? '已设为当前' : '设为当前',
                    ),
                    h(
                      'a',
                      { href: item.prototype_url, target: '_blank', rel: 'noreferrer', style: { ...button, textDecoration: 'none' } },
                      '打开',
                    ),
                  ),
                )
              }),
        ),
        h(
          'div',
          { style: hint },
          '产物写在工作区的 .modao/：<项目>.summary.json 是结构摘要，<项目>.proto.json 是原始结构，<项目>.html 是导出文件，current.json 是当前锚点。这些文件不会自动进对话，需要时再让我读。',
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'modao', order: 60, label: () => '墨刀' },
            ModaoSection,
          ),
        )
      },
    }
  },
})
