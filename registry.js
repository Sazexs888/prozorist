import {score} from './scoring.js?v=d497f53a';
const $ = id => document.getElementById(id);
const el = (t, x, cls) => { const e = document.createElement(t); if (x !== undefined) e.textContent = x; if (cls) e.className = cls; return e; };
const get = u => fetch(u).then(r => { if (!r.ok) throw new Error(); return r.json(); });
const num = x => x.toFixed(1).replace('.', ',');

// Галузі з таблиці зведено до кількох груп, щоб їх можна було перемикати кнопками.
const GROUPS = [['Магазини', /^(рітейл|e-commerce|дитячі|побутові)/], ['Мода й краса', /^(мода|косметика)/], ['Їжа й напої', /^(їжа|напої|алкогольні|HoReCa)/]], OTHER = 'Послуги';
const groupOf = s => (GROUPS.find(g => g[1].test(s)) || [OTHER])[0];

try {
  const [m, data, plan] = await Promise.all(['/prozorist/method.json?v=d497f53a', '/prozorist/data/benchmark.json?v=d497f53a', '/prozorist/data/campaigns.json?v=d497f53a'].map(get));
  start(m, data.campaigns.length ? data.campaigns : plan.campaigns, data.campaigns.length > 0);
} catch { $('count').textContent = 'Не вдалося завантажити реєстр. Оновіть сторінку.'; }
$('body').removeAttribute('data-wait');

function start(m, campaigns, ready) {
  const rows = campaigns.map(c => {
    if (!ready) return {...c, human: null, diff: null};
    const ans = Object.fromEntries(c.answers_final.map((v, i) => [i + 1, v])), h = score(m, ans, {...c.flags_final, no_amount: ans[1] === 0});
    return {...c, ans, human: h.score, level: h.level, diff: typeof c.ai_score === 'number' ? Math.abs(c.ai_score - h.score) : null};
  });
  let group = '';
  const counts = rows.reduce((n, r) => ({...n, [groupOf(r.sector)]: (n[groupOf(r.sector)] || 0) + 1}), {});
  $('groups').replaceChildren(...['', ...GROUPS.map(g => g[0]), OTHER].filter(g => !g || counts[g]).map(g => {
    const b = el('button', g || 'Усі'); b.type = 'button'; b.append(el('span', String(g ? counts[g] : rows.length))); b.setAttribute('aria-pressed', String(!g));
    b.addEventListener('click', () => { group = g; for (const x of $('groups').children) x.setAttribute('aria-pressed', String(x === b)); draw(); }); return b;
  }));
  $('empty').hidden = ready; $('sortBox').hidden = !ready;
  if (ready) summary(rows); else { $('sort').value = 'name'; $('doneCount').textContent = `0 із ${rows.length}`; $('doneBar').style.width = '0'; }

  function draw() {
    const word = $('find').value.trim().toLowerCase(), k = $('sort').value;
    const list = rows.filter(r => (!group || groupOf(r.sector) === group) && `${r.company} ${r.campaign}`.toLowerCase().includes(word));
    list.sort((a, b) => k === 'name' ? a.company.localeCompare(b.company, 'uk') : k === 'diff' ? (b.diff ?? -1) - (a.diff ?? -1) : b.human - a.human);
    $('count').textContent = list.length ? list.length === rows.length ? '' : `Показано ${list.length} із ${rows.length}` : 'Нічого не знайдено. Змініть пошук або галузь.';
    $('rows').className = ready ? 'list' : 'list plain';
    $('rows').replaceChildren(...list.map(r => {
      const li = el('li'), name = el('div', undefined, 'name');
      if (ready) { const b = el('button', r.company, 'link'); b.type = 'button'; b.addEventListener('click', () => show(r, b)); name.append(b); } else name.append(el('strong', r.company));
      name.append(el('div', r.campaign, 'camp')); li.append(name);
      const sc = el('div', undefined, 'sc');
      if (ready) {
        for (const [t, v] of [['люди', r.human], ['система', typeof r.ai_score === 'number' ? r.ai_score : '—']]) { const s = el('span', t); s.prepend(el('b', String(v))); sc.append(s); }
        sc.append(el('span', r.level.name, `badge ${r.level.color}`));
      } else if (/^https:\/\//.test(r.url || '')) { const a = el('a', 'Про кампанію'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', `Про кампанію ${r.company} «${r.campaign}», відкриється в новій вкладці`); sc.append(a); }
      li.append(sc); return li;
    }));
  }
  let from = null;
  function show(r, button) {
    from = button; $('detail').hidden = false; $('dTitle').textContent = `${r.company} — ${r.campaign}`; $('dMeta').textContent = `Перевірено: ${r.checked_at} · бал людей ${r.human}`;
    const names = {1: 'так', 0.5: 'частково', 0: 'ні'};
    $('dRows').replaceChildren(...m.criteria.flatMap(c => [el('h3', c.name, 'crit'), ...c.questions.map(q => {
      const row = el('div', undefined, 'q'), v = names[r.ans[q.id]], u = (r.sources || {})[q.id]; row.append(el('p', `${q.id}. ${q.text}`), el('b', v));
      if (/^https?:\/\//i.test(u || '')) { const d = el('div', undefined, 'ev'), a = el('a', 'джерело'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; d.append(a); row.append(d); } return row; })]));
    $('dTitle').focus({preventScroll: true}); $('detail').scrollIntoView();
  }
  $('close').addEventListener('click', () => { $('detail').hidden = true; if (from?.isConnected) from.focus(); });
  $('sort').addEventListener('change', draw); $('find').addEventListener('input', draw); draw();
}

function summary(rows) {
  const ai = rows.filter(r => r.diff !== null), avg = a => a.reduce((s, x) => s + x, 0) / a.length;
  const tiles = [[rows.length, 'кампаній оцінили люди'], [num(avg(rows.map(r => r.human))), 'середній бал людей']];
  if (ai.length) tiles.push([num(avg(ai.map(r => r.diff))), 'середня різниця з системою, балів'], [`${ai.filter(r => r.diff <= 10).length} із ${ai.length}`, 'різниця до 10 балів']);
  $('stats').hidden = false; $('stats').replaceChildren(...tiles.map(([v, t]) => { const d = el('div'); d.append(el('b', String(v)), el('span', t)); return d; }));
  if (!ai.length) return;
  $('chartCard').hidden = false;
  const svg = (t, a, x) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); if (x !== undefined) e.textContent = x; $('plot').append(e); return e; };
  const X = v => 50 + v * 3.5, Y = v => 360 - v * 3.5;
  for (const v of [0, 25, 50, 75, 100]) { svg('line', {x1: X(v), x2: X(v), y1: Y(0), y2: Y(100)}); svg('line', {x1: X(0), x2: X(100), y1: Y(v), y2: Y(v)}); svg('text', {x: X(v), y: 377, 'text-anchor': 'middle'}, v); svg('text', {x: 42, y: Y(v) + 4, 'text-anchor': 'end'}, v); }
  svg('line', {class: 'diag', x1: X(0), y1: Y(0), x2: X(100), y2: Y(100)});
  svg('text', {x: X(50), y: 396, 'text-anchor': 'middle'}, 'Бал людей'); svg('text', {x: 13, y: Y(50), 'text-anchor': 'middle', transform: `rotate(-90 13 ${Y(50)})`}, 'Бал системи');
  for (const r of ai) { const c = svg('circle', {class: 'dot', cx: X(r.human), cy: Y(r.ai_score), r: 6}); const t = document.createElementNS('http://www.w3.org/2000/svg', 'title'); t.textContent = `${r.company}: люди ${r.human}, система ${r.ai_score}`; c.append(t); }
}
