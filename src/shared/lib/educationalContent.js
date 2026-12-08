/**
 * Unified, XSS-safe Educational Content Parser & Renderer.
 *
 * Supports:
 * - Markdown headings, bold/italic, blockquotes, ordered/unordered lists
 * - Markdown tables (including pipe tables with or without alignment separator lines)
 * - Fenced code blocks (```python, ```sql, ```html, ```css, ```js) with indentation preservation & syntax highlighting
 * - Auto-formatting recovery for collapsed inline Python snippets extracted from PDFs
 * - Inline code (`code`), math expressions ($...$), and literal escaped HTML tags (<h1> stays text)
 * - Strictly validated image URLs (https:// or data:image/(png|jpeg|gif|webp))
 *
 * Zero raw HTML injection: React components render JSX nodes, and exported HTML uses escapeHtml() everywhere.
 */

const HTML_ESCAPE_MAP = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

const SAFE_IMAGE_URL_REGEX =
  /^(?:https:\/\/[^\s"'<>]+|data:image\/(?:png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+)$/i;

const PYTHON_KEYWORDS = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield',
  'range',
  'print',
  'len',
  'int',
  'str',
  'list',
  'dict',
  'set',
  'tuple',
  'sum',
  'min',
  'max',
]);

const SQL_KEYWORDS = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'AND',
  'OR',
  'NOT',
  'ORDER',
  'BY',
  'GROUP',
  'HAVING',
  'JOIN',
  'INNER',
  'LEFT',
  'RIGHT',
  'FULL',
  'OUTER',
  'ON',
  'AS',
  'DISTINCT',
  'LIMIT',
  'OFFSET',
  'INSERT',
  'INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE',
  'CREATE',
  'ALTER',
  'DROP',
  'TABLE',
  'TRUNCATE',
  'COUNT',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'ASC',
  'DESC',
  'LIKE',
  'IN',
  'BETWEEN',
  'IS',
  'NULL',
  'UNION',
]);

/**
 * Escapes HTML meta-characters so arbitrary strings render safely as literal text.
 *
 * @param {string} value
 * @returns {string}
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

/**
 * Validates safe image URLs to block javascript: or SVG script vectors.
 *
 * @param {string} url
 * @returns {boolean}
 */
export function isSafeImageUrl(url) {
  if (typeof url !== 'string') return false;
  return SAFE_IMAGE_URL_REGEX.test(url.trim());
}

/**
 * Recovers readable multiline Python indentation when PDF/DOCX extraction
 * collapsed short Python code inline after a prompt sentence.
 *
 * Example:
 * "Что вернет вызов функции f(5 ) ?def f(n): if n <= 1 : return 1 return n + f(n - 2 )"
 *
 * @param {string} text
 * @returns {string}
 */
export function preprocessEducationalText(text) {
  if (typeof text !== 'string' || !text) return '';

  let normalized = text.replace(/\r\n/g, '\n');

  // Some imported DOC/PDF questions contain a literal "n" where a line
  // break was lost (for example: "Python?n scores = ..."). Recover the
  // boundary before applying the fenced-code recovery below.
  normalized = normalized
    .replace(/\?n(?=\s*(?:scores\s*=|[A-Za-z_]\w*\s*=|print\s*\())/g, '?\n')
    .replace(/(\})\s+(?=[A-Za-z_]\w*\s*=)/g, '$1\n');

  // Skip auto-splitting if fenced code blocks are already present
  if (!normalized.includes('```')) {
    // Case 1: Inline collapsed Python "Prompt? def f(n): if n <= 1: return 1 return n + f(n - 2)"
    const inlineDefMatch = normalized.match(
      /^([\s\S]*?[?:.])\s*(def\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*:[\s\S]+)$/
    );
    if (inlineDefMatch) {
      const promptPart = inlineDefMatch[1].trim();
      let codePart = inlineDefMatch[2]
        .replace(/\s+\(/g, '(')
        .replace(/\(\s+/g, '(')
        .replace(/\s+\)/g, ')')
        .replace(/\s+:/g, ':')
        .trim();

      // Reconstruct indented Python lines for common header/body keywords
      codePart = codePart
        .replace(
          /^(def\s+[^\n:]+:)\s+(if\s+[^\n:]+:)\s+(return\s+[^\n]+?)\s+(return\s+[^\n]+)$/i,
          '$1\n    $2\n        $3\n    $4'
        )
        .replace(
          /^(def\s+[^\n:]+:)\s+(if\s+[^\n:]+:)\s+(return\s+[^\n]+?)\s+(else:)\s+(return\s+[^\n]+)$/i,
          '$1\n    $2\n        $3\n    $4\n        $5'
        );

      if (codePart.includes('\n')) {
        normalized = `${promptPart}\n\`\`\`python\n${codePart}\n\`\`\``;
      } else {
        // General single-line colon-header split (def ...: ... or for ...: ...)
        codePart = codePart.replace(
          /\b(def\s+[^\n:]+:|for\s+[^\n:]+:|while\s+[^\n:]+:|if\s+[^\n:]+:|elif\s+[^\n:]+:|else:)\s+/g,
          '$1\n    '
        );
        normalized = `${promptPart}\n\`\`\`python\n${codePart}\n\`\`\``;
      }
    } else {
      // Case 2: Prompt followed by un-fenced multiline Python code block
      const multiPyMatch = normalized.match(
        /^([\s\S]+?\n)((?:def\s+|for\s+|while\s+|s\s*=\s*|a\s*=\s*|x\s*=\s*)[\s\S]+)$/m
      );
      if (
        multiPyMatch &&
        /\n/.test(multiPyMatch[2]) &&
        (/\bprint\s*\(/.test(multiPyMatch[2]) ||
          /\breturn\b/.test(multiPyMatch[2]) ||
          /\bfor\s+\w+\s+in\s+/.test(multiPyMatch[2]))
      ) {
        const prefix = multiPyMatch[1].trimEnd();
        const rawCode = multiPyMatch[2].trim();
        // Split only if suffix doesn't trail with another natural prose question
        const lines = rawCode.split('\n');
        const codeLines = [];
        const trailingProse = [];
        let seenNonCode = false;
        for (const l of lines) {
          if (
            !seenNonCode &&
            (/^\s+/.test(l) ||
              /^(?:def|for|while|if|elif|else|return|print|[a-zA-Z_]\w*\s*(?:[+\-*/]?=|\[|\())/.test(
                l.trim()
              ) ||
              l.trim() === '')
          ) {
            codeLines.push(l);
          } else {
            seenNonCode = true;
            trailingProse.push(l);
          }
        }
        if (codeLines.length >= 2) {
          normalized = `${prefix}\n\`\`\`python\n${codeLines.join('\n').trim()}\n\`\`\`${
            trailingProse.length > 0 ? `\n\n${trailingProse.join('\n')}` : ''
          }`;
        }
      }

      // Case 3: imported Python snippets collapsed onto one line after the
      // prompt. Keep the prompt as prose and make the executable suffix a
      // readable code block.
      const inlinePythonMatch = normalized.match(
        /^([\s\S]*?[?:.])\s*((?:[A-Za-z_]\w*\s*=|print\s*\()[\s\S]+)$/
      );
      if (inlinePythonMatch && /\b(?:print|\.get\s*\(|\[.*?\]\s*[+\-*/]?=)/.test(inlinePythonMatch[2])) {
        const promptPart = inlinePythonMatch[1].trim();
        const codePart = inlinePythonMatch[2]
          .replace(/\s+(?=[A-Za-z_]\w*\s*=)/g, '\n')
          .replace(/\s+(?=print\s*\()/g, '\n')
          .trim();
        normalized = `${promptPart}\n\`\`\`python\n${codePart}\n\`\`\``;
      }
    }
  }

  return normalized;
}

function isTableSeparatorLine(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
  return (
    cells.length >= 2 &&
    cells.every((c) => /^:?-{1,}:?$/.test(c))
  );
}

function splitPipeRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function parseTableAlignment(sepLine) {
  return splitPipeRow(sepLine).map((cell) => {
    const startsColon = cell.startsWith(':');
    const endsColon = cell.endsWith(':');
    if (startsColon && endsColon) return 'center';
    if (endsColon) return 'right';
    return 'left';
  });
}

function looksLikePipeTableRow(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  // Avoid mistaking logical OR expressions in prose like `A | B` when only 1 pipe without space/columns
  const parts = splitPipeRow(trimmed);
  return parts.length >= 3 || (trimmed.startsWith('|') && parts.length >= 2);
}

/**
 * Lightweight deterministic syntax tokenizer for Python / SQL / HTML / JS code blocks.
 *
 * @param {string} code
 * @param {string} [language='']
 * @returns {Array<{ type: 'keyword'|'string'|'number'|'comment'|'tag'|'plain', value: string }>}
 */
export function tokenizeCodeLine(line, language = '') {
  if (!line) return [{ type: 'plain', value: '' }];
  const lang = (language || '').toLowerCase().trim();
  const isSql = lang === 'sql' || lang === 'sqlite' || lang === 'postgresql';
  const isHtml = lang === 'html' || lang === 'xml';
  const keywords = isSql ? SQL_KEYWORDS : PYTHON_KEYWORDS;

  const tokens = [];
  const pattern = isHtml
    ? /(<\/?[a-zA-Z0-9-]+[^>]*>|<!--[\s\S]*?-->|"[^"]*"|'[^']*')/g
    : /(#.*$|--.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  let lastIdx = 0;
  let match;
  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: 'plain', value: line.slice(lastIdx, match.index) });
    }
    const val = match[0];
    if (val.startsWith('#') || val.startsWith('--') || val.startsWith('<!--')) {
      tokens.push({ type: 'comment', value: val });
    } else if (val.startsWith('<')) {
      tokens.push({ type: 'tag', value: val });
    } else if (val.startsWith('"') || val.startsWith("'")) {
      tokens.push({ type: 'string', value: val });
    } else if (/^\d/.test(val)) {
      tokens.push({ type: 'number', value: val });
    } else if (
      keywords.has(val) ||
      (isSql && keywords.has(val.toUpperCase()))
    ) {
      tokens.push({ type: 'keyword', value: val });
    } else {
      tokens.push({ type: 'plain', value: val });
    }
    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < line.length) {
    tokens.push({ type: 'plain', value: line.slice(lastIdx) });
  }

  return tokens;
}

/**
 * Parses educational markdown content into safe block AST nodes.
 * Supports paragraphs, headings, lists, blockquotes, markdown/pipe tables,
 * fenced code blocks, and safe images.
 *
 * @param {string} rawText
 * @returns {Array<object>}
 */
export function parseEducationalBlocks(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return [];
  }

  const text = preprocessEducationalText(rawText);
  const lines = text.split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // 1. Fenced code block (only when closing ``` exists so unclosed fence doesn't eat remaining text)
    if (trimmed.startsWith('```')) {
      let closingIdx = -1;
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].trim().startsWith('```')) {
          closingIdx = j;
          break;
        }
      }
      if (closingIdx !== -1) {
        const language = trimmed.slice(3).trim();
        const codeContent = lines.slice(i + 1, closingIdx).join('\n');
        blocks.push({
          type: 'code',
          language,
          content: codeContent,
        });
        i = closingIdx + 1;
        continue;
      }
    }

    // 2. Markdown image ![alt](url) on its own line
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch && isSafeImageUrl(imgMatch[2])) {
      blocks.push({
        type: 'image',
        alt: imgMatch[1] || 'Иллюстрация к заданию',
        src: imgMatch[2].trim(),
      });
      i++;
      continue;
    }

    // 3. Markdown or raw pipe table (2+ consecutive pipe rows)
    if (
      looksLikePipeTableRow(line) &&
      i + 1 < lines.length &&
      (isTableSeparatorLine(lines[i + 1]) || looksLikePipeTableRow(lines[i + 1]))
    ) {
      const headers = splitPipeRow(line);
      let rowStart = i + 1;
      let alignments = headers.map(() => 'left');

      if (isTableSeparatorLine(lines[i + 1])) {
        alignments = parseTableAlignment(lines[i + 1]);
        rowStart = i + 2;
      }

      const rows = [];
      let k = rowStart;
      while (k < lines.length && looksLikePipeTableRow(lines[k])) {
        if (!isTableSeparatorLine(lines[k])) {
          rows.push(splitPipeRow(lines[k]));
        }
        k++;
      }

      blocks.push({
        type: 'table',
        headers,
        alignments,
        rows,
      });
      i = k;
      continue;
    }

    // 4. Headings (#, ##, ###, ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: Math.min(4, Math.max(2, headingMatch[1].length)),
        content: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // 5. Blockquote
    if (trimmed.startsWith('> ')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2).trim());
        i++;
      }
      blocks.push({
        type: 'quote',
        content: quoteLines.join('\n'),
      });
      continue;
    }

    // 6. Bullet or numbered list
    if (/^(?:[-*•]\s+|\d+[.)]\s+)/.test(trimmed)) {
      const ordered = /^\d+[.)]\s+/.test(trimmed);
      const listItems = [];
      while (i < lines.length) {
        const lt = lines[i].trim();
        if (ordered && /^\d+[.)]\s+/.test(lt)) {
          listItems.push(lt.replace(/^\d+[.)]\s+/, ''));
          i++;
        } else if (!ordered && /^[-*•]\s+/.test(lt)) {
          listItems.push(lt.replace(/^[-*•]\s+/, ''));
          i++;
        } else {
          break;
        }
      }
      blocks.push({
        type: 'list',
        ordered,
        items: listItems,
      });
      continue;
    }

    // 7. Paragraph (collect contiguous non-structural lines so pre-wrap line breaks stay crisp)
    const paraLines = [];
    while (i < lines.length) {
      const cur = lines[i];
      const ct = cur.trim();
      if (!ct) break;
      if (
        ct.startsWith('```') ||
        /^#{1,4}\s+/.test(ct) ||
        ct.startsWith('> ') ||
        looksLikePipeTableRow(cur) ||
        /^!\[([^\]]*)\]\(([^)]+)\)$/.test(ct)
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({
        type: 'paragraph',
        content: paraLines.join('\n'),
      });
    } else {
      blocks.push({
        type: 'paragraph',
        content: line,
      });
      i++;
    }
  }

  return blocks;
}

/**
 * Tokenizes inline markdown/code/math tokens cleanly without touching HTML tag literals like <h1>.
 *
 * @param {string} text
 * @returns {Array<{ type: 'text'|'code'|'bold'|'math', content: string }>}
 */
export function tokenizeInlineEducationalText(text) {
  if (text === null || text === undefined) return [];
  const str = String(text);
  if (!str) return [];

  const parts = str.split(/(`[^`]+`|\*\*[^*]+\*\*|\$[^$\n]+\$)/g);
  const tokens = [];

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      tokens.push({ type: 'code', content: part.slice(1, -1) });
    } else if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      tokens.push({ type: 'bold', content: part.slice(2, -2) });
    } else if (part.startsWith('$') && part.endsWith('$') && part.length >= 3) {
      tokens.push({ type: 'math', content: part.slice(1, -1) });
    } else {
      tokens.push({ type: 'text', content: part });
    }
  }

  return tokens;
}

const TOKEN_COLOR_MAP = Object.freeze({
  keyword: '#2563eb',
  string: '#16a34a',
  number: '#9333ea',
  comment: '#64748b',
  tag: '#be123c',
  plain: '#0f172a',
});

/**
 * Renders inline educational content safely into escaped HTML string for offline report export.
 *
 * @param {string} text
 * @returns {string}
 */
export function renderInlineEducationalHtml(text) {
  const tokens = tokenizeInlineEducationalText(text);
  return tokens
    .map((tok) => {
      if (tok.type === 'code') {
        return `<code style="font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;background:#f1f5f9;color:#0f172a;padding:1px 5px;border-radius:4px;border:1px solid #e2e8f0;font-size:0.9em;">${escapeHtml(tok.content)}</code>`;
      }
      if (tok.type === 'bold') {
        return `<strong>${escapeHtml(tok.content)}</strong>`;
      }
      if (tok.type === 'math') {
        return `<span style="font-family:'Times New Roman',Georgia,serif;font-style:italic;background:#f8fafc;padding:0 3px;border-radius:3px;">${escapeHtml(tok.content)}</span>`;
      }
      return escapeHtml(tok.content);
    })
    .join('');
}

/**
 * Renders full educational content (Markdown, tables, code blocks, lists, math, safe images)
 * into a self-contained, XSS-safe HTML fragment for protocol export.
 *
 * @param {string} rawText
 * @returns {string}
 */
export function renderEducationalHtml(rawText) {
  const blocks = parseEducationalBlocks(rawText);
  if (blocks.length === 0) return '';

  return blocks
    .map((block) => {
      switch (block.type) {
        case 'code': {
          const langHeader = block.language
            ? `<div style="background:#e2e8f0;color:#475569;font-size:11px;font-weight:700;text-transform:uppercase;padding:4px 10px;border-bottom:1px solid #cbd5e1;font-family:'JetBrains Mono',monospace;">${escapeHtml(block.language)}</div>`
            : '';
          const linesHtml = block.content
            .split('\n')
            .map((line) =>
              tokenizeCodeLine(line, block.language)
                .map((tok) =>
                  tok.type === 'plain'
                    ? escapeHtml(tok.value)
                    : `<span style="color:${TOKEN_COLOR_MAP[tok.type] || '#0f172a'};${tok.type === 'keyword' ? 'font-weight:600;' : ''}">${escapeHtml(tok.value)}</span>`
                )
                .join('')
            )
            .join('\n');
          return `<div style="margin:10px 0;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;overflow-x:auto;">${langHeader}<pre style="margin:0;padding:12px;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;line-height:1.5;white-space:pre;color:#0f172a;"><code>${linesHtml}</code></pre></div>`;
        }
        case 'table': {
          const thHtml = block.headers
            .map(
              (h, idx) =>
                `<th style="border:1px solid #cbd5e1;padding:6px 10px;background:#f1f5f9;font-weight:700;text-align:${block.alignments[idx] || 'left'};font-size:13px;">${renderInlineEducationalHtml(h)}</th>`
            )
            .join('');
          const rowsHtml = block.rows
            .map(
              (row) =>
                `<tr>${block.headers
                  .map(
                    (_, cIdx) =>
                      `<td style="border:1px solid #cbd5e1;padding:6px 10px;text-align:${block.alignments[cIdx] || 'left'};font-size:13px;">${renderInlineEducationalHtml(row[cIdx] || '')}</td>`
                  )
                  .join('')}</tr>`
            )
            .join('');
          return `<div style="overflow-x:auto;margin:10px 0;"><table style="width:100%;border-collapse:collapse;background:#ffffff;"><thead><tr>${thHtml}</tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
        }
        case 'heading': {
          const size = block.level === 2 ? '16px' : block.level === 3 ? '15px' : '14px';
          return `<div style="font-weight:700;font-size:${size};margin:8px 0 4px;color:#0f172a;">${renderInlineEducationalHtml(block.content)}</div>`;
        }
        case 'quote':
          return `<blockquote style="margin:8px 0;padding:8px 12px;border-left:3px solid #64748b;background:#f8fafc;color:#334155;">${renderInlineEducationalHtml(block.content)}</blockquote>`;
        case 'list': {
          const tag = block.ordered ? 'ol' : 'ul';
          const items = block.items
            .map((it) => `<li style="margin-bottom:4px;">${renderInlineEducationalHtml(it)}</li>`)
            .join('');
          return `<${tag} style="margin:8px 0;padding-left:20px;">${items}</${tag}>`;
        }
        case 'image':
          return `<div style="margin:10px 0;"><img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt)}" style="max-width:100%;height:auto;border-radius:6px;border:1px solid #e2e8f0;" /></div>`;
        default:
          return `<div style="margin-bottom:6px;white-space:pre-wrap;">${renderInlineEducationalHtml(block.content)}</div>`;
      }
    })
    .join('');
}
