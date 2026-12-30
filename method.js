import {weights, penalties} from './scoring.js?v=d497f53a';
const $ = id => document.getElementById(id);
const el = (t, x, cls) => { const e = document.createElement(t); if (x !== undefined) e.textContent = x; if (cls) e.className = cls; return e; };
const row = cells => { const tr = el('tr'); cells.forEach((c, i) => tr.append(el('td', c, i ? 'n' : undefined))); return tr; };
const n = x => String(x).replace('.', ',');
const m = await fetch('/prozorist/method.json?v=d497f53a').then(r => r.json()).catch(e => { $('body').removeAttribute('data-wait'); throw e; });
const w = weights(m), p = penalties(m);
$('cap').textContent = m.cap_without_evidence; $('pf').textContent = m.penalty_factor;
$('w').append(...m.criteria.map(c => row([`${c.id}. ${c.name}`, n(c.survey_mean.toFixed(2)), n(w[c.id].toFixed(3))])));
$('f').append(...m.flags.map(f => row([f.text, `${n((f.survey_share * 100).toFixed(1))} %`, `−${p[f.id]}`])));
$('l').append(...m.levels.map((l, i) => row([l.name, `${l.min}–${i ? m.levels[i - 1].min - 1 : 100}`])));
$('qs').append(...m.criteria.flatMap(c => {
  const ul = el('ul', undefined, 'ql');
  for (const q of c.questions) { const li = el('li'), g = el('div', undefined, 'note'); g.append(el('b', 'Так: '), `${q.yes} `, el('b', 'Частково: '), q.partial); li.append(el('p', `${q.id}. ${q.text}`), g); ul.append(li); }
  const h = el('h3', `${c.id}. ${c.name}`); h.style.marginTop = '26px'; return [h, ul];
}));
$('body').removeAttribute('data-wait');
if (location.hash.length > 1) $(location.hash.slice(1))?.scrollIntoView();
