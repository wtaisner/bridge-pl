// Reusable Code Mode body: read this file once and paste into tools.execute.
// Drives one complete deal via Playwright MCP using hint-driven choices.
// Waiting for bot moves happens INSIDE one async browser_evaluate call (MutationObserver),
// so one deal costs ~52 MCP calls total instead of hundreds of polling round trips.
const P = tools.playwright;
const parse = (r) => {
  const m = String(r).match(/### Result\n([\s\S]*?)(?:\n### |$)/);
  if (!m) return null;
  const body = m[1].trim();
  try { return JSON.parse(body); } catch { return body; }
};
const stateFn = `async () => {
  const snap = () => {
    const q = s => document.querySelector(s);
    const all = s => [...document.querySelectorAll(s)];
    const seat = s => {
      const el = q('.table__' + s.toLowerCase());
      return el ? {
        label: el.querySelector('.hand__label')?.textContent?.trim() ?? null,
        playable: all('button.card', el).map(b => b.getAttribute('aria-label')),
        count: all('.card', el).length
      } : null;
    };
    const s = {
      seats: { N: seat('N'), W: seat('W'), E: seat('E'), S: seat('S') },
      bids: all('.bidding-box button').map(b => ({ t: b.textContent.trim(), d: b.disabled, hint: b.classList.contains('bid-btn--hint') })),
      hintDisabled: all('button').find(b => b.textContent.trim() === 'Podpowiedź')?.disabled ?? null,
      undoDisabled: all('button').find(b => b.textContent.trim() === 'Cofnij')?.disabled ?? null,
      suggested: q('button.card.card--suggested')?.getAttribute('aria-label') ?? null,
      hint: q('.hintbar')?.textContent?.trim() ?? null,
      review: q('.review__text')?.textContent?.trim() ?? null,
      result: q('.result-panel, .result')?.textContent?.trim() ?? null,
      score: q('.topbar__score')?.textContent?.trim() ?? null,
      header: q('.topbar')?.textContent?.trim().slice(0, 220) ?? null
    };
    s.ready = !!(s.result || s.review || s.bids.length || Object.values(s.seats).some(h => h && h.playable.length));
    return s;
  };
  let s = snap();
  if (s.ready) return s;
  await new Promise(resolve => {
    const obs = new MutationObserver(() => { if (snap().ready) { obs.disconnect(); clearTimeout(timer); resolve(); } });
    const timer = setTimeout(() => { obs.disconnect(); resolve(); }, 4000);
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'disabled'] });
  });
  return snap();
}`;
const state = async () => parse(await P.browser_evaluate({ function: stateFn }));
const click = (target, element) => P.browser_click({ target, element });

async function playDeal(maxSteps = 80) {
  const log = [];
  // Fresh browser sessions show <StartScreen> first; dismiss it before reading game state.
  const hasStart = parse(await P.browser_evaluate({
    function: `() => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Zacznij grę')`
  }));
  if (hasStart === true) await click('button:has-text("Zacznij grę")', 'Zacznij grę');
  for (let step = 0; step < maxSteps; step++) {
    const s = await state();
    if (!s || !s.ready) { log.push({ step, stuck: 'not ready' }); break; }
    if (s.result) return { log, result: s.result, score: s.score, header: s.header };
    if (s.review) { await click('.review button', 'Dalej'); log.push({ step, phase: 'review' }); continue; }
    let choice;
    if (s.bids.length > 0) {
      if (!s.hintDisabled) await click('button:has-text("Podpowiedź")', 'Podpowiedź');
      const hs = await state();
      choice = hs?.bids.find(b => b.hint && !b.d)?.t ?? hs?.bids.find(b => b.t === 'Pas' && !b.d)?.t;
      if (choice) await click(`.bidding-box button:text-is("${choice}")`, `bid ${choice}`);
      log.push({ step, phase: 'auction', choice, legal: s.bids.filter(b => !b.d).map(b => b.t), hint: hs?.hint?.slice(0, 100) || undefined });
    } else {
      const playable = Object.values(s.seats).filter(h => h && h.playable.length > 0).flatMap(h => h.playable);
      if (!s.hintDisabled) await click('button:has-text("Podpowiedź")', 'Podpowiedź');
      const hs = await state();
      choice = hs?.suggested ?? playable[0];
      if (choice) await click(`button.card[aria-label="${choice}"]`, `card ${choice}`);
      log.push({ step, phase: 'play', choice, playable: playable.length, hint: hs?.hint?.slice(0, 80) || undefined });
    }
    if (!choice) { log.push({ step, stuck: 'no legal choice' }); break; }
  }
  return { log, result: null, score: null, header: null };
}

const deal = await playDeal();
const consoleWarnings = parse(await P.browser_console_messages({ level: 'warning' }));
return { deal, consoleWarnings };
