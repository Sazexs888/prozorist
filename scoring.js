// Індекс прозорості (ІП): одна формула для сайту, сервера й аналізу даних.
// Модуль «чистий»: лише обчислення, без мережі й без ШІ. Працює в браузері, Node та Cloudflare.

/** Відповідь у число: «так» = 1, «частково» = 0,5, «ні» = 0. Порожня відповідь = 0. */
export function answerValue(method, value) {
  if (typeof value === 'number') {
    if (![0, 0.5, 1].includes(value)) throw new Error(`Неприпустиме значення відповіді: ${value}`);
    return value;
  }
  if (value === undefined || value === null || value === '') return 0;
  const v = method.answer_values[String(value).trim().toLowerCase()];
  if (v === undefined) throw new Error(`Невідома відповідь: «${value}»`);
  return v;
}

/**
 * Ваги критеріїв. mode:
 *  - "survey" (за замовчуванням) — середні бали з опитування, нормовані до суми 1;
 *  - "equal" — усі по 0,2 (для перевірки стійкості);
 *  - об'єкт {K1: число, ...} — власні середні бали (наприклад, лише дорослі респонденти).
 */
export function weights(method, mode = 'survey') {
  const means = method.criteria.map(c => {
    if (mode === 'equal') return 1;
    if (mode === 'survey') return c.survey_mean;
    if (typeof mode === 'object' && mode[c.id] !== undefined) return mode[c.id];
    throw new Error(`Невідомий режим ваг або немає значення для ${c.id}`);
  });
  const total = means.reduce((a, b) => a + b, 0);
  return Object.fromEntries(method.criteria.map((c, i) => [c.id, means[i] / total]));
}

/** Штраф за кожну тривожну ознаку = частка респондентів × коефіцієнт, округлено. */
export function penalties(method, factor = method.penalty_factor) {
  return Object.fromEntries(method.flags.map(f => [f.id, Math.round(f.survey_share * factor)]));
}

export function level(method, score) {
  return method.levels.find(l => score >= l.min);
}

/**
 * Обчислює ІП.
 * answers — {номер питання: «так»/«частково»/«ні» або 1/0.5/0}; flags — {id ознаки: true/false}.
 * Повертає бал 0–100, внесок кожного критерію, застосовані штрафи й рівень.
 */
export function score(method, answers = {}, flags = {}, opts = {}) {
  const w = weights(method, opts.weights || 'survey');
  const pen = penalties(method, opts.penaltyFactor ?? method.penalty_factor);
  const criteria = method.criteria.map(c => {
    const vals = c.questions.map(q => answerValue(method, answers[q.id]));
    const value = (vals.reduce((a, b) => a + b, 0) / vals.length) * 100;
    return {id: c.id, name: c.name, value, weight: w[c.id], contribution: value * w[c.id]};
  });
  const base = criteria.reduce((a, c) => a + c.contribution, 0);
  const applied = method.flags.filter(f => flags[f.id] === true).map(f => ({id: f.id, text: f.text, points: pen[f.id]}));
  let raw = base - applied.reduce((a, p) => a + p.points, 0);
  raw = Math.min(100, Math.max(0, raw));
  // Стеля: без жодного підтвердженого факту про гроші (K1) і про отримувача (K3) бал не вище 49.
  const k1 = criteria.find(c => c.id === 'K1').value, k3 = criteria.find(c => c.id === 'K3').value;
  const capped = k1 === 0 && k3 === 0 && raw > method.cap_without_evidence;
  if (capped) raw = method.cap_without_evidence;
  const rounded = Math.round(raw);
  return {score: rounded, raw, base, criteria, penalties: applied, capped, level: level(method, rounded)};
}

/** Пояснення для звіту: що найбільше знизило бал. */
export function explain(method, result, answers = {}) {
  const reasons = [];
  for (const c of method.criteria) {
    for (const q of c.questions) {
      const v = answerValue(method, answers[q.id]);
      if (v < 1) reasons.push({criterion: c.id, question: q.id, text: q.text, lost: ((1 - v) / c.questions.length) * 100 * result.criteria.find(x => x.id === c.id).weight});
    }
  }
  for (const p of result.penalties) reasons.push({flag: p.id, text: p.text, lost: p.points});
  return reasons.sort((a, b) => b.lost - a.lost);
}
