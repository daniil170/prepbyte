import { getTopicLabel } from '@features/question-bank';
import {
  escapeHtml,
  renderEducationalHtml,
  renderInlineEducationalHtml,
} from '@shared/lib/educationalContent';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export function formatMatchingLetters(pairResults = [], useCorrect = false) {
  if (!Array.isArray(pairResults) || pairResults.length === 0) return '—';
  const parts = pairResults
    .map((p) => {
      const idx = useCorrect ? p.correctChoice : p.userChoice;
      return typeof idx === 'number' && idx >= 0
        ? `${p.label}-${idx + 1}`
        : null;
    })
    .filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : '—';
}

/**
 * Generates a self-contained, XSS-safe offline HTML document containing the full exam protocol.
 */
export function generateHtmlReport({
  session,
  totalScore,
  maxPossibleScore,
  percentage,
  passed,
  part1Score,
  part2Score,
  part1MaxScore = 30,
  part2MaxScore = 20,
  detailedResults,
}) {
  const formattedDate = escapeHtml(
    new Date(session?.completedAt || Date.now()).toLocaleString('ru-RU')
  );
  const userId = escapeHtml(session?.userId || 'Учащийся PrepByte');
  const sessionId = escapeHtml(session?.id || 'session-demo');

  const questionsHtml = detailedResults
    .map((r, idx) => {
      const isMatching = Boolean(
        r.isMatching &&
        Array.isArray(r.pairResults) &&
        r.pairResults.length > 0 &&
        r.matching
      );
      const typeText = isMatching
        ? 'Соответствие (2 б.)'
        : r.isMultipleChoice
          ? 'Множественный выбор (2 б.)'
          : r.isContext
            ? 'Контекстное задание (1 б.)'
            : 'Одиночный выбор (1 б.)';
      const statusColor = r.isCorrect
        ? '#16a34a'
        : r.isPartiallyCorrect
          ? '#ca8a04'
          : '#dc2626';
      const pointsText = r.isCorrect
        ? `+${r.pointsAwarded} / ${r.maxPoints} б.`
        : r.isPartiallyCorrect
          ? `+${r.pointsAwarded} / ${r.maxPoints} б.`
          : `0 / ${r.maxPoints} б.`;

      const contextHtml = r.contextText
        ? `<div style="background:#f8fafc;border:1px solid #cbd5e1;border-left:3px solid #0f172a;border-radius:6px;padding:10px 12px;margin-bottom:12px;">
             <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#475569;margin-bottom:6px;">Общий контекст${r.contextTitle ? `: ${escapeHtml(r.contextTitle)}` : ''}</div>
             <div style="font-size:13px;color:#1e293b;">${renderEducationalHtml(r.contextText)}</div>
           </div>`
        : '';

      const bodyText =
        r.contextText &&
        typeof r.questionText === 'string' &&
        r.questionText.startsWith(r.contextText)
          ? r.questionText.slice(r.contextText.length).trim()
          : r.questionText;

      const questionBodyHtml = renderEducationalHtml(bodyText || '');

      let answersBlockHtml = '';
      if (isMatching) {
        answersBlockHtml = r.pairResults
          .map((pair) => {
            const userRightText =
              typeof pair.userChoice === 'number' &&
              r.matching.right?.[pair.userChoice]
                ? `${pair.userChoice + 1}) ${r.matching.right[pair.userChoice]}`
                : 'Не выбрано';
            const correctRightText =
              typeof pair.correctChoice === 'number' &&
              r.matching.right?.[pair.correctChoice]
                ? `${pair.correctChoice + 1}) ${r.matching.right[pair.correctChoice]}`
                : '—';

            const bg = pair.isMatch
              ? '#f0fdf4'
              : pair.userChoice === null
                ? '#fffbeb'
                : '#fef2f2';
            const border = pair.isMatch
              ? '#86efac'
              : pair.userChoice === null
                ? '#fde68a'
                : '#fca5a5';
            const tag = pair.isMatch
              ? '<span style="background:#bbf7d0;color:#14532d;font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px;">✓ Совпало</span>'
              : pair.userChoice === null
                ? '<span style="background:#fef08a;color:#713f12;font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px;">★ Пропущено</span>'
                : '<span style="background:#fecaca;color:#7f1d1d;font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px;">✗ Ошибка</span>';

            return `
              <div style="display:flex;align-items:flex-start;justify-content:space-between;padding:8px 12px;border:1px solid ${border};background:${bg};border-radius:6px;margin-bottom:6px;font-size:14px;">
                <div>
                  <div><strong>${escapeHtml(pair.label)}.</strong> ${renderInlineEducationalHtml(pair.leftText)}</div>
                  <div style="font-size:12px;color:#334155;margin-top:4px;">
                    <strong>Ваш выбор:</strong> ${renderInlineEducationalHtml(userRightText)}
                    ${!pair.isMatch ? ` · <strong>Правильно:</strong> ${renderInlineEducationalHtml(correctRightText)}` : ''}
                  </div>
                </div>
                ${tag}
              </div>
            `;
          })
          .join('');
      } else {
        const userAnsList = Array.isArray(r.userAnswers) ? r.userAnswers : [];
        const correctAnsList = Array.isArray(r.correctAnswers)
          ? r.correctAnswers
          : [];

        answersBlockHtml = (r.options || [])
          .map((opt, optIdx) => {
            const letter = OPTION_LETTERS[optIdx] || optIdx + 1;
            const isUser = userAnsList.includes(optIdx);
            const isCorrect = correctAnsList.includes(optIdx);

            let bg = '#ffffff';
            let border = '#e2e8f0';
            let tag = '';

            if (isUser && isCorrect) {
              bg = '#f0fdf4';
              border = '#86efac';
              tag =
                '<span style="background:#bbf7d0;color:#14532d;font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px;">✓ Ваш верный ответ</span>';
            } else if (isUser && !isCorrect) {
              bg = '#fef2f2';
              border = '#fca5a5';
              tag =
                '<span style="background:#fecaca;color:#7f1d1d;font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px;">✗ Ваш ошибочный выбор</span>';
            } else if (!isUser && isCorrect) {
              bg = '#fffbeb';
              border = '#fde68a';
              tag =
                '<span style="background:#fef08a;color:#713f12;font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px;">★ Правильный ответ</span>';
            }

            return `
              <div style="display:flex;align-items:flex-start;justify-content:space-between;padding:8px 12px;border:1px solid ${border};background:${bg};border-radius:6px;margin-bottom:6px;font-size:14px;">
                <div><strong>${escapeHtml(letter)}.</strong> ${renderInlineEducationalHtml(opt)}</div>
                ${tag}
              </div>
            `;
          })
          .join('');
      }

      const explanationHtml = r.explanation
        ? `<div style="background:#f8fafc;border-left:3px solid #64748b;padding:10px 12px;margin-top:10px;border-radius:4px;font-size:13px;color:#334155;">
             <strong style="display:block;margin-bottom:4px;color:#475569;text-transform:uppercase;font-size:11px;">Пояснение к решению:</strong>
             <div>${renderEducationalHtml(r.explanation)}</div>
           </div>`
        : '';

      const topicLabel = escapeHtml(getTopicLabel(r.topic) || r.topic);

      return `
        <div style="border:1px solid #e2e8f0;border-left:4px solid ${statusColor};border-radius:8px;padding:16px;margin-bottom:16px;background:#ffffff;page-break-inside:avoid;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
            <div>
              <span style="font-weight:800;font-size:15px;color:#0f172a;">Вопрос №${idx + 1}</span>
              <span style="background:#f1f5f9;color:#475569;font-size:12px;padding:2px 8px;border-radius:4px;margin-left:8px;">${topicLabel}</span>
              <span style="font-size:12px;color:#64748b;margin-left:8px;">(${escapeHtml(typeText)})</span>
            </div>
            <span style="font-weight:800;font-size:14px;color:${statusColor};">${escapeHtml(pointsText)}</span>
          </div>
          ${contextHtml}
          <div style="font-size:14px;color:#1e293b;margin-bottom:12px;">${questionBodyHtml}</div>
          <div>${answersBlockHtml}</div>
          ${explanationHtml}
        </div>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Протокол ЕНТ Информатика — ${userId} (${totalScore} из ${maxPossibleScore})</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 24px; line-height: 1.5; }
    .sheet { max-width: 860px; margin: 0 auto; background: #ffffff; padding: 40px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.08); border: 1px solid #e2e8f0; }
    .header-box { border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 24px; }
    .score-box { background: #f1f5f9; border: 2px solid #cbd5e1; border-radius: 8px; padding: 20px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 28px; }
    @media print { body { background: #ffffff; padding: 0; } .sheet { box-shadow: none; border: none; padding: 0; max-width: 100%; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header-box">
      <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;letter-spacing:0.08em;margin-bottom:8px;">
        <span>Республика Казахстан · Официальный формат ЕНТ</span>
        <span>PrepByte Информатика</span>
      </div>
      <h1 style="font-size:22px;margin:0 0 6px;text-align:center;color:#0f172a;">ПРОТОКОЛ РЕЗУЛЬТАТОВ ПРОБНОГО ТЕСТИРОВАНИЯ ЕНТ</h1>
      <p style="font-size:14px;color:#475569;margin:0;text-align:center;">Предмет: Информатика (${detailedResults.length} заданий / ${maxPossibleScore} баллов)</p>
      
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;background:#f8fafc;padding:12px;border-radius:6px;border:1px solid #e2e8f0;margin-top:16px;font-size:13px;">
        <div><strong style="color:#64748b;display:block;font-size:11px;">УЧАЩИЙСЯ:</strong> ${userId}</div>
        <div><strong style="color:#64748b;display:block;font-size:11px;">ДАТА И ВРЕМЯ:</strong> ${formattedDate}</div>
        <div><strong style="color:#64748b;display:block;font-size:11px;">ID СЕССИИ:</strong> ${sessionId}</div>
      </div>
    </div>

    <div class="score-box">
      <div>
        <div style="font-size:12px;font-weight:700;color:#64748b;text-transform:uppercase;">Итоговый балл</div>
        <div style="font-size:42px;font-weight:900;line-height:1;color:#0f172a;margin:6px 0;">${totalScore} <span style="font-size:20px;color:#64748b;">/ ${maxPossibleScore}</span> <span style="font-size:18px;color:#2563eb;">(${percentage}%)</span></div>
        <span style="display:inline-block;padding:4px 10px;border-radius:4px;font-size:12px;font-weight:700;background:${passed ? '#dcfce7' : '#fee2e2'};color:${passed ? '#166534' : '#991b1b'};">
          ${passed ? '✓ Пороговый балл сдан' : '✗ Пороговый балл не набран'}
        </span>
      </div>
      <div style="text-align:right;font-size:14px;color:#334155;">
        <div><strong>Часть 1 (№ 1–30):</strong> ${part1Score} из ${part1MaxScore} б.</div>
        <div style="margin-top:4px;"><strong>Часть 2 (№ 31–40):</strong> ${part2Score} из ${part2MaxScore} б.</div>
      </div>
    </div>

    <h2 style="font-size:16px;border-bottom:2px solid #0f172a;padding-bottom:6px;margin:28px 0 16px;">РАЗБОР ВСЕХ ЗАДАНИЙ (1–${detailedResults.length})</h2>
    <div>${questionsHtml}</div>

    <div style="border-top:1px solid #e2e8f0;padding-top:16px;margin-top:32px;display:flex;justify-content:space-between;font-size:12px;color:#64748b;">
      <span>Сгенерировано платформой PrepByte · ЕНТ Информатика</span>
      <span>${formattedDate}</span>
    </div>
  </div>
</body>
</html>`;
}
