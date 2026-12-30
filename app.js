import {score, explain} from './scoring.js?v=a9e43abf';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const num = (x, d = 1) => x.toFixed(d).replace('.', ',');
const web = u => /^https?:\/\//i.test(u || '') ? u : ''; // у посилання потрапляє лише звичайна вебадреса
const link = (href, text) => { const a = el('a', text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const today = () => new Intl.DateTimeFormat('sv-SE').format(new Date());
const showDate = iso => /^\d{4}-\d\d-\d\d$/.test(iso || '') ? iso.split('-').reverse().join('.') : iso || '';
const VALUES = ['так', 'частково', 'ні'], DRAFT = 'manual-draft';
// Що шукати для кожного питання, якщо людина відповідає сама.
const SEARCH = {1: 'благодійна акція сума млн грн', 2: 'звіт про використання коштів благодійність', 3: 'звіт благодійна акція сума отримувач', 4: 'благодійна акція триває', 5: 'благодійна програма компанії', 6: 'благодійність 2024 2025 2026', 7: 'благодійний фонд отримувач', 8: 'благодійний фонд подяка партнеру', 9: 'благодійний фонд ЄДРПОУ', 10: 'соціальна відповідальність допомога', 11: 'передала обладнання послуги допомога', 12: 'чому підтримуємо благодійний фонд', 13: 'результати благодійної акції', 14: 'на зібрані кошти придбали передали', 15: 'підсумки благодійної акції'};

const method = await fetch('/prozorist/method.json?v=a9e43abf').then(r => { if (!r.ok) throw new Error(); return r.json(); }).catch(() => null);

/** {mode: 'online' | 'manual' | 'demo', report, answers, original, flags, originalFlags, evidence, quotes, input} */
let state = null;
let job = null; // поточний онлайн-аналіз; ручна перевірка, приклад або «Скасувати» його зупиняють

// ---------- запит ----------
const formInput = () => ({company: $('company').value.trim(), campaign: $('campaign').value.trim(), site: $('site').value.trim()});
const post = (url, body, signal) => fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body), signal});

function showMessage(text, kind = 'err', manual = true) {
  const m = $('message'); m.hidden = false; m.className = `msg ${kind}`; m.replaceChildren(el('span', text));
  if (manual) { const b = el('button', 'Перевірити вручну', 'link'); b.type = 'button'; b.addEventListener('click', startManual); m.append(' ', b); }
}

function stopJob() {
  if (!job) return;
  job.abort.abort(); clearInterval(job.timer); job = null;
  $('progress').hidden = true; $('go').disabled = false; $('live').textContent = '';
}

async function runOnline(evt) {
  evt.preventDefault();
  const input = formInput();
  if (input.company.length < 2) { $('company').focus(); return; }
  stopJob(); hideReport(); $('message').hidden = true;
  const mine = job = {abort: new AbortController(), timer: 0}, started = Date.now();
  $('progress').hidden = false; $('go').disabled = true; $('about').hidden = true; $('live').textContent = 'Аналіз почався'; $('progress').scrollIntoView({block: 'center'});
  const tick = () => {
    const s = Math.round((Date.now() - started) / 1000); $('elapsed').textContent = s;
    const active = s < 4 ? 0 : s < 14 ? 1 : 2; // приблизно: сервер не повідомляє про проміжні кроки
    [...$('steps').children].forEach((li, i) => { li.className = i < active ? 'done' : i === active ? 'active' : ''; });
  };
  tick(); mine.timer = setInterval(tick, 1000);
  let data;
  try {
    const res = await post('https://prozorist-api.axonnmt.workers.dev/api/analyze', input, AbortSignal.any ? AbortSignal.any([mine.abort.signal, AbortSignal.timeout(240000)]) : mine.abort.signal);
    data = await res.json().catch(() => ({message: 'Сервер повернув некоректну відповідь. Спробуйте ще раз.'}));
  } catch { data = {message: navigator.onLine === false ? 'Немає інтернету. Перевірте з’єднання.' : 'Сервер аналізу не відповів. Спробуйте ще раз.'}; }
  if (job !== mine) return; // тим часом людина почала щось інше
  stopJob();
  if (data.status === 'ok' || data.status === 'insufficient_data') openReport(data, input);
  else { $('about').hidden = false; showMessage(data.message || 'Не вдалося виконати аналіз.', data.status === 'limited' || data.status === 'unavailable' ? 'info' : 'err'); }
}

function openReport(data, input, mode = 'online') {
  const answers = Object.fromEntries(data.answers.map(a => [a.q, a.value]));
  state = {mode, report: data, answers, original: {...answers}, flags: {...data.flags}, originalFlags: {...data.flags}, quotes: data.quotes || {}, input,
    evidence: Object.fromEntries(data.answers.map(a => [a.q, {quote: a.quote, url: a.url, site: a.site, note: a.note}]))};
  showReport();
  if (mode === 'online') {
    const q = new URLSearchParams(Object.entries(input).filter(([, v]) => v));
    history.replaceState(null, '', `/prozorist/?${q}`);
    void checkQuotes(state);
  }
}

/** Якщо цитату ще не звірено під час аналізу, сервер відкриває сторінки-джерела й дивиться, чи є там цитати. Бал від цього не змінюється. */
async function checkQuotes(current) {
  const byPage = new Map();
  for (const a of current.report.answers) if (a.quote && a.url && !current.quotes[a.q] && !byPage.has(a.url)) byPage.set(a.url, a.q);
  const queue = [...byPage.values()];
  const worker = async () => {
    for (let q; (q = queue.shift()) !== undefined;) {
      for (const wait of [0, 61000]) { // щойно збережений звіт може з’явитися у сховищі не одразу
        if (wait) await new Promise(r => setTimeout(r, wait));
        if (state !== current) return;
        const data = await post('https://prozorist-api.axonnmt.workers.dev/api/quotes', {...current.input, q}).then(r => r.json()).catch(() => null);
        if (state !== current) return;
        if (data?.status === 'ok') { Object.assign(current.quotes, data.results); showQuoteMarks(); }
        if (data?.status !== 'no_report') break;
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

const QUOTE_MARKS = {'є на сторінці': ['✓ Цитату знайдено на сторінці', 'ok'], 'є частково': ['≈ На сторінці сформульовано інакше', 'doubt'],
  'не знайдено': ['! Цитати на сторінці не знайдено, перевірте за посиланням', 'doubt'], 'сторінка не відкрилась': ['Сторінка не відкрилась для перевірки', '']};
function showQuoteMarks() {
  for (const node of document.querySelectorAll('[data-quote]')) {
    const [text, cls] = QUOTE_MARKS[state.quotes?.[node.dataset.quote]] || ['', ''];
    node.textContent = text; node.className = `mark ${cls}`.trim(); node.hidden = !text;
  }
}

// ---------- ручна перевірка ----------
function startManual() {
  stopJob();
  const input = formInput(), answers = Object.fromEntries(Array.from({length: 15}, (_, i) => [i + 1, 'ні']));
  state = {mode: 'manual', input, report: {company: input.company || 'Компанія без назви', campaign: input.campaign, checked_at: today(), sources: [], summary: ''},
    answers, original: {...answers}, flags: {}, originalFlags: {}, evidence: {}, quotes: {}};
  showReport();
}
const readDraft = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT)); return d?.mode === 'manual' && d.answers && d.report ? d : null; } catch { return null; } };
function saveDraft() { // ручна робота не зникає, якщо сторінку оновили чи закрили
  if (state?.mode !== 'manual' || !edited()) return;
  try { localStorage.setItem(DRAFT, JSON.stringify(state)); } catch { /* приватний режим */ }
}

// ---------- звіт ----------
const hideReport = () => { state = null; $('report').hidden = true; };

function showReport() {
  $('message').hidden = true; $('about').hidden = true; $('progress').hidden = true;
  if (state.mode !== 'online') history.replaceState(null, '', '/prozorist/');
  $('share').hidden = state.mode !== 'online'; $('demoNote').hidden = state.mode !== 'demo'; $('resume').hidden = true;
  render();
  $('repTitle').focus({preventScroll: true});
  $('report').scrollIntoView();
}

function edited() {
  return Object.keys(state.answers).some(k => state.answers[k] !== state.original[k])
    || method.flags.some(f => f.id !== 'no_amount' && Boolean(state.flags[f.id]) !== Boolean(state.originalFlags[f.id]));
}

function render() {
  const rep = state.report, changed = edited();
  const insufficient = rep.status === 'insufficient_data' && !changed;
  const flags = {...state.flags, no_amount: state.answers[1] === 'ні'};
  const blank = state.mode === 'manual' && !changed; // ручну перевірку щойно відкрито: нуль тут означав би оцінку, якої ще немає
  const result = score(method, state.answers, flags), lvl = insufficient || blank ? method.levels.at(-1) : result.level;

  $('report').hidden = false;
  $('scoreNum').textContent = insufficient || blank ? '—' : result.score;
  $('scoreOf').textContent = insufficient || blank ? 'немає бала' : 'зі 100';
  const fill = insufficient || blank ? 0 : Math.round(result.score / 5) * 5; // банки намальовано з кроком 5
  $('scoreJar').src = $('scoreJar').src.replace(/jar-\d+/, `jar-${String(fill).padStart(3, '0')}`);
  $('levelBadge').textContent = blank ? 'Ще не оцінено' : lvl.name; $('levelBadge').className = `badge ${lvl.color}`;
  $('repTitle').textContent = rep.company_identified || rep.company;
  const campaign = rep.campaign_analyzed || rep.campaign;
  $('repMeta').textContent = [campaign && `Кампанія: ${campaign}`, `Перевірено ${showDate(rep.checked_at)}`,
    {manual: 'Ручна перевірка', demo: 'Вигаданий приклад', online: rep.cached ? 'Збережений звіт' : 'Онлайн-аналіз'}[state.mode]].filter(Boolean).join(' · ');
  $('repSummary').textContent = insufficient ? 'У відкритих джерелах замало перевірюваної інформації про благодійність цієї компанії, тому бала немає. Це не означає, що компанія не допомагає: лише що це не можна перевірити публічно.'
    : blank ? 'Дайте відповіді на питання нижче. Біля кожного є кнопка пошуку в Google: знайдіть сторінку, оберіть відповідь і вставте посилання.' : rep.summary || '';
  $('repSummary').hidden = !$('repSummary').textContent;
  $('editedNote').hidden = !changed || state.mode === 'manual';
  $('cappedNote').hidden = insufficient || blank || !result.capped;
  $('why').hidden = insufficient || blank;

  $('bars').replaceChildren(...result.criteria.map(c => {
    const row = el('div', undefined, 'bar-row'), head = el('div'), bar = el('div', undefined, 'bar'), fill = el('i');
    const name = el('span', `${c.name} `); name.append(el('small', `вага ${num(c.weight, 2)}`));
    head.append(name, el('b', `${Math.round(c.value)} / 100`)); fill.style.width = `${c.value}%`; bar.append(fill); row.append(head, bar); return row;
  }));
  const lost = explain(method, result, state.answers).slice(0, 5);
  $('reasons').replaceChildren(...(lost.length ? lost.map(r => { const li = el('li'); li.append(el('b', `−${num(r.lost)}`), el('span', r.question ? `Питання ${r.question}. ${r.text}` : `Тривожна ознака: ${r.text.toLowerCase()}`)); return li; })
    : [el('li', 'Нічого: на всі питання є підтвердження.', 'all')]));

  $('answers').replaceChildren(...method.criteria.flatMap((c, i) => {
    const head = el('h3', c.name, 'crit'); head.append(el('span', `${Math.round(result.criteria[i].value)} / 100`));
    return [head, ...c.questions.map(questionRow)];
  }));

  $('flags').replaceChildren(...method.flags.map(f => {
    const li = el('li'), lab = el('label'), cb = el('input'); cb.type = 'checkbox'; cb.id = `flag-${f.id}`; cb.checked = Boolean(flags[f.id]);
    lab.append(cb, el('span', `${f.text} (−${Math.round(f.survey_share * method.penalty_factor)})${f.id === 'no_amount' ? ' — випливає з питання 1' : ''}`)); li.append(lab);
    if (f.id === 'no_amount') cb.disabled = true; else cb.addEventListener('change', () => { state.flags[f.id] = cb.checked; update(cb.id); });
    const ev = (rep.flag_evidence || []).find(x => x.id === f.id);
    if (ev && web(ev.url)) { const p = el('p', `«${ev.quote}» `, 'note'); p.append(link(ev.url, 'джерело')); li.append(p); }
    return li;
  }));

  const sources = (rep.sources || []).filter(s => web(s.uri));
  $('sourcesCard').hidden = !sources.length;
  $('sources').replaceChildren(...sources.map(s => { const li = el('li'); li.append(link(s.uri, s.title || hostOf(s.uri))); return li; }));
  $('disclaimer').textContent = `Оцінка ґрунтується лише на публічних джерелах станом на ${showDate(rep.checked_at)}. Вона не є висновком про чесність чи наміри компанії.`;
  showUnsourced(); showQuoteMarks();
}

function questionRow(q) {
  const ev = state.evidence[q.id] || {}, value = state.answers[q.id], isEdited = state.mode !== 'manual' && value !== state.original[q.id];
  const row = el('div', undefined, `q${isEdited ? ' edited' : ''}`); row.dataset.v = value;
  const sel = el('select'); sel.id = `q-${q.id}`; sel.setAttribute('aria-label', `Відповідь на питання ${q.id}`);
  for (const v of VALUES) { const o = el('option', v[0].toUpperCase() + v.slice(1)); o.value = v; o.selected = v === value; sel.append(o); }
  sel.addEventListener('change', () => { state.answers[q.id] = sel.value; update(sel.id); });
  const box = el('div', undefined, 'ev');
  if (ev.quote) box.append(el('blockquote', `«${ev.quote}»`));
  if (web(ev.url)) { const p = el('p'); p.append(link(ev.url, ev.site || hostOf(ev.url))); box.append(p); }
  if (ev.quote && ev.url) { const mark = el('p', '', 'mark'); mark.dataset.quote = q.id; mark.hidden = true; box.append(mark); }
  if (ev.note) box.append(el('p', ev.note, 'note'));
  if (state.mode === 'manual') {
    const p = el('p', '', 'note'); p.append(el('b', 'Так: '), `${q.yes} `, el('b', 'Частково: '), q.partial); box.append(p);
    const words = [state.input?.company, state.input?.campaign, SEARCH[q.id]].filter(Boolean).join(' '), s = el('p');
    s.append(link(`https://www.google.com/search?q=${encodeURIComponent(words)}`, 'Шукати в Google')); box.append(s);
  }
  if ((state.mode === 'manual' && value !== 'ні') || isEdited) {
    const inp = el('input'); inp.type = 'url'; inp.id = `src-${q.id}`; inp.placeholder = 'https:// — посилання на джерело'; inp.value = ev.userUrl || ''; inp.setAttribute('aria-label', `Посилання на джерело для питання ${q.id}`);
    inp.addEventListener('input', () => { state.evidence[q.id] = {...state.evidence[q.id], userUrl: inp.value}; showUnsourced(); saveDraft(); });
    box.append(inp);
  }
  if (!box.children.length) box.append(el('p', 'Підтвердження не знайдено', 'note'));
  row.append(el('p', `${q.id}. ${q.text}`), sel, box); return row;
}

/** Перемальовує звіт і повертає фокус туди, де людина працювала: інакше з клавіатури довелося б починати спочатку. */
function update(focusId) { render(); $(focusId)?.focus({preventScroll: true}); saveDraft(); }

/** Змінені вручну «так» і «частково» без посилання: за методикою таку відповідь зараховувати не можна. */
function showUnsourced() {
  const list = Object.keys(state.answers).filter(q => state.answers[q] !== 'ні' && (state.mode === 'manual' || state.answers[q] !== state.original[q])
    && !web(state.evidence[q]?.userUrl?.trim()) && !web(state.evidence[q]?.url));
  $('unsourcedNote').hidden = !list.length;
  $('unsourcedNote').textContent = list.length ? `Немає посилання на джерело: ${list.length === 1 ? 'питання' : 'питання №'} ${list.join(', ')}. Без нього відповідь за методикою має бути «ні».` : '';
}

async function share() {
  const b = $('share'), url = location.href;
  let text = 'Посилання скопійовано';
  try { await navigator.clipboard.writeText(url); } catch { text = 'Скопіюйте адресу з рядка браузера'; }
  b.textContent = text; $('live').textContent = text; setTimeout(() => { b.textContent = 'Скопіювати посилання'; }, 3000);
}

async function showDemo() {
  stopJob();
  const data = await fetch('/prozorist/data/example.json?v=a9e43abf').then(r => r.json()).catch(() => null);
  if (data) openReport(data, {}, 'demo'); else showMessage('Приклад не завантажився. Оновіть сторінку.', 'err', false);
}

// ---------- початок ----------
if (!method) showMessage('Не вдалося завантажити методику. Оновіть сторінку.', 'err', false);
else {
  $('form').addEventListener('submit', runOnline);
  $('manual').addEventListener('click', startManual);
  $('demo').addEventListener('click', showDemo);
  $('cancel').addEventListener('click', () => { stopJob(); $('about').hidden = false; $('company').focus(); });
  $('resume').addEventListener('click', () => { const d = readDraft(); if (d) { stopJob(); state = d; showReport(); } });
  $('print').addEventListener('click', () => window.print());
  $('share').addEventListener('click', share);
  $('again').addEventListener('click', () => { hideReport(); $('about').hidden = false; $('resume').hidden = !readDraft(); history.replaceState(null, '', '/prozorist/'); scrollTo({top: 0}); $('company').focus(); $('company').select(); });
  $('resume').hidden = !readDraft();
  // Адреса з назвою компанії відкриває лише готовий звіт і ніколи не запускає новий аналіз сама.
  const q = new URLSearchParams(location.search), company = (q.get('company') || '').slice(0, 120);
  if (company) {
    for (const k of ['company', 'campaign', 'site']) $(k).value = (q.get(k) || '').slice(0, $(k).maxLength);
    if ($('campaign').value || $('site').value) $('more').open = true;
    const input = formInput(), data = await post('https://prozorist-api.axonnmt.workers.dev/api/analyze', {...input, cachedOnly: true}).then(r => r.json()).catch(() => null);
    if (!job && !state) {
      if (data?.answers) openReport(data, input);
      else showMessage('Збереженого звіту вже немає: він живе 7 днів. Натисніть «Перевірити», щоб зробити новий.', 'info', false);
    }
  }
}
document.documentElement.dataset.ready = '1';
