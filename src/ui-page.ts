import type { MemoryUiSnapshot } from './ui.js'

/** Render a dependency-free management page that a dsh client adapter can mount. */
export function renderMemoryPage(snapshot: MemoryUiSnapshot): string {
  const rows = snapshot.records.map(record => `
    <tr data-memory-id="${escapeHtml(record.id)}">
      <td><code>${escapeHtml(record.id)}</code></td>
      <td>${escapeHtml(record.scope)}</td>
      <td>${escapeHtml(record.type)}</td>
      <td>${escapeHtml(record.status)}</td>
      <td>${escapeHtml(record.content)}</td>
      <td><button data-action="explain" data-id="${escapeHtml(record.id)}">来源</button></td>
      <td><button data-action="delete" data-id="${escapeHtml(record.id)}">删除</button></td>
    </tr>`).join('')
  return `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>dsh Memory</title></head>
<body>
  <main id="dsh-memory">
    <h1>Memory</h1>
    <section aria-label="memory-settings">
      <label>自动写入 <input type="checkbox" data-setting="autoCapture" ${snapshot.settings.autoCapture ? 'checked' : ''}></label>
      <label>自动整理 <input type="checkbox" data-setting="autoCurate" ${snapshot.settings.autoCurate ? 'checked' : ''}></label>
      <label>自动召回 <input type="checkbox" data-setting="autoInject" ${snapshot.settings.autoInject ? 'checked' : ''}></label>
    </section>
    <table><thead><tr><th>ID</th><th>范围</th><th>类型</th><th>状态</th><th>内容</th><th>来源</th><th>操作</th></tr></thead>
    <tbody>${rows}</tbody></table>
  </main>
</body>
</html>`
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}
