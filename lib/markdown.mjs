function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderMarkdown(markdown) {
  const lines = String(markdown || '').split('\n');
  const output = [];
  const inline = (text) => {
    let value = escapeHtml(text);
    value = value.replace(/`([^`]+)`/g, '<code>$1</code>');
    value = value.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    value = value.replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    value = value.replace(
      /playground\.modelhike:(\d+)(?:\s*\(bytes\s*(\d+\.\.\d+)\))?/g,
      (_, line, bytes) => `<button type="button" class="lab-line-link" data-line="${line}"${bytes ? ` title="bytes ${bytes}"` : ''}>Line ${line}</button>`,
    );
    return value;
  };
  let list = false;
  const closeList = () => {
    if (list) {
      output.push('</ul>');
      list = false;
    }
  };
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (/^\s*\|/.test(line) && index + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[index + 1])) {
      closeList();
      const cells = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
      let html = `<div class="table-wrap"><table><thead><tr>${cells(line).map((cell) => `<th>${inline(cell)}</th>`).join('')}</tr></thead><tbody>`;
      index += 2;
      while (index < lines.length && /^\s*\|/.test(lines[index])) {
        html += `<tr>${cells(lines[index]).map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`;
        index++;
      }
      output.push(`${html}</tbody></table></div>`);
      continue;
    }
    if (/^```/.test(line)) {
      closeList();
      const body = [];
      index++;
      while (index < lines.length && !/^```/.test(lines[index])) {
        body.push(lines[index]);
        index++;
      }
      output.push(`<pre class="lab-spec-code"><code>${escapeHtml(body.join('\n'))}</code></pre>`);
      index++;
      continue;
    }
    if (/^###\s/.test(line)) {
      closeList();
      output.push(`<h3>${inline(line.replace(/^###\s/, ''))}</h3>`);
    } else if (/^##\s/.test(line)) {
      closeList();
      output.push(`<h2>${inline(line.replace(/^##\s/, ''))}</h2>`);
    } else if (/^#\s/.test(line)) {
      closeList();
      output.push(`<h1>${inline(line.replace(/^#\s/, ''))}</h1>`);
    } else if (/^\s*[-*]\s/.test(line)) {
      if (!list) {
        output.push('<ul>');
        list = true;
      }
      output.push(`<li>${inline(line.replace(/^\s*[-*]\s/, ''))}</li>`);
    } else if (/^>\s?|^WARNING/.test(line)) {
      closeList();
      output.push(`<div class="lab-spec-note">${inline(line.replace(/^>\s?/, ''))}</div>`);
    } else if (line.trim() === '') {
      closeList();
    } else {
      closeList();
      output.push(`<p>${inline(line)}</p>`);
    }
    index++;
  }
  closeList();
  return output.join('\n');
}
