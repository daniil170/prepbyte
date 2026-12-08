import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  isSafeImageUrl,
  parseEducationalBlocks,
  preprocessEducationalText,
  renderEducationalHtml,
} from './educationalContent';

describe('educationalContent parser & safe HTML renderer', () => {
  it('escapes raw HTML tags such as <h1> and <script> in text', () => {
    const html = renderEducationalHtml(
      'Какой тег задает главный заголовок? <h1>Заголовок</h1> <script>alert(1)</script>'
    );

    expect(html).toContain('&lt;h1&gt;Заголовок&lt;/h1&gt;');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<h1>');
    expect(html).not.toContain('<script>');
  });

  it('escapes HTML special characters directly in escapeHtml', () => {
    expect(escapeHtml('<div class="x">&\'test\'</div>')).toBe(
      '&lt;div class=&quot;x&quot;&gt;&amp;&#39;test&#39;&lt;/div&gt;'
    );
  });

  it('rejects unsafe javascript:, http:, and SVG vectors while allowing https/raster base64 assets', () => {
    expect(isSafeImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeImageUrl('data:text/html,<script>1</script>')).toBe(false);
    expect(isSafeImageUrl('http://insecure.example/pic.png')).toBe(false);
    expect(isSafeImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(
      isSafeImageUrl('https://firebasestorage.googleapis.com/v0/b/x/o/pic.png')
    ).toBe(true);
  });

  it('parses Markdown pipe tables (including :-: single-dash alignment separators) into HTML <table> without leaving separator row', () => {
    const mdTable = [
      '| ID | Name | Score |',
      '| :-: | :--- | --: |',
      '| 1 | Алия | 95 |',
      '| 2 | Тимур | 88 |',
    ].join('\n');

    const blocks = parseEducationalBlocks(mdTable);
    const tableBlock = blocks.find((b) => b.type === 'table');
    expect(tableBlock).toBeDefined();
    expect(tableBlock.rows).toHaveLength(2);

    const html = renderEducationalHtml(mdTable);
    expect(html).toContain('<table');
    expect(html).toContain('<th');
    expect(html).not.toContain(':-:');
    expect(html).toContain('Алия');
    expect(html).toContain('88');
  });

  it('restores collapsed inline Python statements into readable multi-line fenced code', () => {
    const collapsed =
      'Что вернет вызов функции f(5)? def f(n): if n <= 1: return 1 return n + f(n - 2)';
    const blocks = parseEducationalBlocks(collapsed);

    const codeBlock = blocks.find((b) => b.type === 'code');
    expect(codeBlock).toBeDefined();
    expect(codeBlock.content).toContain('def f(n):');
    expect(codeBlock.content).toContain('if n <= 1:');
    expect(codeBlock.content).toContain('return n + f(n - 2)');
  });

  it('repairs the literal n separator used by the imported Python question', () => {
    const repaired = preprocessEducationalText(
      'Что выведет программа на Python?n scores = {"Алия": 42, "Данияр": 38} scores["Алия"] += 5 scores["Тимур"] = scores.get("Арман", 40) print(sum(scores.values()))'
    );

    expect(repaired).toContain('```python');
    expect(repaired).toContain('scores =');
    expect(repaired).toContain('print(sum(scores.values()))');
  });
});
