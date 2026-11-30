import { useMemo } from 'react';
import {
  parseEducationalBlocks,
  tokenizeCodeLine,
  tokenizeInlineEducationalText,
} from '@shared/lib/educationalContent';
import styles from './EducationalContent.module.css';

export function InlineEducationalText({ text }) {
  const tokens = useMemo(() => tokenizeInlineEducationalText(text), [text]);
  if (!tokens.length) return null;

  return (
    <>
      {tokens.map((tok, index) => {
        if (tok.type === 'code') {
          return (
            <code key={index} className={styles.inlineCode}>
              {tok.content}
            </code>
          );
        }
        if (tok.type === 'bold') {
          return (
            <strong key={index} className={styles.boldText}>
              {tok.content}
            </strong>
          );
        }
        if (tok.type === 'math') {
          return (
            <span key={index} className={styles.mathSpan}>
              {tok.content}
            </span>
          );
        }
        return tok.content;
      })}
    </>
  );
}

/**
 * Safe unified educational block renderer (Markdown, code syntax highlighting, tables, math, safe images).
 * Never uses dangerouslySetInnerHTML; literal HTML tags render strictly as escaped text.
 */
export function EducationalContent({ text }) {
  const blocks = useMemo(() => parseEducationalBlocks(text), [text]);

  if (!text || blocks.length === 0) {
    return null;
  }

  return (
    <div className={styles.content}>
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'code': {
            const lines = block.content.split('\n');
            return (
              <div key={index} className={styles.codeContainer}>
                {block.language ? (
                  <div className={styles.codeHeader}>{block.language}</div>
                ) : null}
                <pre className={styles.pre}>
                  <code className={styles.code}>
                    {lines.map((line, lIdx) => {
                      const lineTokens = tokenizeCodeLine(line, block.language);
                      return (
                        <span key={lIdx} className={styles.codeLine}>
                          {lineTokens.map((t, tIdx) =>
                            t.type === 'plain' ? (
                              t.value
                            ) : (
                              <span
                                key={tIdx}
                                className={styles[`tok_${t.type}`] || ''}
                              >
                                {t.value}
                              </span>
                            )
                          )}
                          {lIdx < lines.length - 1 ? '\n' : ''}
                        </span>
                      );
                    })}
                  </code>
                </pre>
              </div>
            );
          }

          case 'table':
            return (
              <div key={index} className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      {block.headers.map((header, hIdx) => (
                        <th
                          key={hIdx}
                          style={{ textAlign: block.alignments[hIdx] || 'left' }}
                        >
                          <InlineEducationalText text={header} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {block.headers.map((_, cIdx) => (
                          <td
                            key={cIdx}
                            style={{
                              textAlign: block.alignments[cIdx] || 'left',
                            }}
                          >
                            <InlineEducationalText text={row[cIdx] || ''} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'heading':
            return (
              <div
                key={index}
                className={`${styles.heading} ${styles[`heading_${block.level}`] || ''}`}
              >
                <InlineEducationalText text={block.content} />
              </div>
            );

          case 'quote':
            return (
              <blockquote key={index} className={styles.quote}>
                <InlineEducationalText text={block.content} />
              </blockquote>
            );

          case 'list': {
            const ListTag = block.ordered ? 'ol' : 'ul';
            return (
              <ListTag key={index} className={styles.list}>
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className={styles.listItem}>
                    <InlineEducationalText text={item} />
                  </li>
                ))}
              </ListTag>
            );
          }

          case 'image':
            return (
              <div key={index} className={styles.imageWrapper}>
                <img
                  src={block.src}
                  alt={block.alt}
                  className={styles.image}
                  loading="lazy"
                />
              </div>
            );

          default:
            return (
              <div key={index} className={styles.paragraph}>
                <InlineEducationalText text={block.content} />
              </div>
            );
        }
      })}
    </div>
  );
}
