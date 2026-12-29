// Reusable Code Mode body: read this file once and paste into tools.execute.
// Drives complete deals via Playwright MCP using hint-driven choices.
// Waiting for bot moves and hint calculations happens INSIDE browser_evaluate,
// so one deal costs ~52 MCP calls total instead of hundreds of polling round trips.
const P = tools.playwright;
const parse = (r) => {
  const m = String(r).match(/### Result\n([\s\S]*?)(?:\n### |$)/);
  if (!m) return null;
  const body = m[1].trim();
  try { return JSON.parse(body); } catch { return body; }
};
// waitFor: 'ready' (bot transitions) | 'hint' (hint result, with phase) | 'fresh-deal' (after Nowe rozdanie)
const makeStateFn = ({ waitFor = 'ready', phase = null, timeout = 5000 } = {}) => `async () => {
  const WAIT_FOR = ${JSON.stringify(waitFor)};
  const PHASE = ${JSON.stringify(phase)};
  const TIMEOUT = ${Number(timeout)};
  const q = s => document.querySelector(s);
  const all = (s, root = document) => [...root.querySelectorAll(s)];
  const seat = s => {
    const el = q('.table__' + s.toLowerCase());
    return el ? {
      label: el.querySelector('.hand__label')?.textContent?.trim() ?? null,
      playable: all('button.card', el).map(b => b.getAttribute('aria-label')),
      count: all('.card', el).length
    } : null;
  };
  const snap = () => {
    const scoreNodes = all('.result__score').map(el => el.textContent.replace(/\\s+/g, ' ').trim());
    const s = {
      seats: { N: seat('N'), W: seat('W'), E: seat('E'), S: seat('S') },
      bids: all('.bidding-box button').map(b => ({ t: b.textContent.trim(), d: b.disabled, hint: b.classList.contains('bid-btn--hint') })),
      hintDisabled: all('button').find(b => b.textContent.trim() === 'Podpowiedź')?.disabled ?? null,
      undoDisabled: all('button').find(b => b.textContent.trim() === 'Cofnij')?.disabled ?? null,
      suggested: q('button.card.card--suggested')?.getAttribute('aria-label') ?? null,
      hint: q('.hintbar')?.textContent?.trim() ?? null,
      review: q('.review__text')?.textContent?.trim() ?? null,
      result: q('.result-panel, .result')?.textContent?.trim() ?? null,
      score: scoreNodes.length >= 2 ? { ns: scoreNodes[0], ew: scoreNodes[1] } : null,
      session: q('.topbar__meta')?.textContent?.replace(/\\s+/g, ' ').trim() ?? null,
      header: q('.topbar')?.textContent?.trim().slice(0, 220) ?? null
    };
    s.ready = !!(s.result || s.review || s.bids.length || Object.values(s.seats).some(h => h && h.playable.length));
    return s;
  };
  const freshDealReady = s =>
    !s.result && !s.review && (s.bids.length > 0 || Object.values(s.seats).some(h => h && h.playable.length));
  const hintSettled = s => {
    if (!s.hint || s.hint === 'Liczę podpowiedź…') return false;
    if (PHASE === 'auction') return s.bids.some(b => b.hint) || /^Nie udało się/.test(s.hint);
    if (PHASE === 'play') return !!s.suggested || /^Nie udało się/.test(s.hint);
    return true;
  };
  const waitDone = s => {
    if (WAIT_FOR === 'ready') return s.ready;
    if (WAIT_FOR === 'fresh-deal') return freshDealReady(s);
    if (WAIT_FOR === 'hint') return hintSettled(s);
    return true;
  };
  let s = snap();
  if (waitDone(s)) {
    s.waitTimedOut = false;
    return s;
  }
  await new Promise(resolve => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      obs.disconnect();
      clearInterval(poll);
      clearTimeout(timer);
      resolve();
    };
    const check = () => { if (waitDone(snap())) finish(); };
    const obs = new MutationObserver(check);
    obs.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'disabled']
    });
    const poll = setInterval(check, 40);
    const timer = setTimeout(finish, TIMEOUT);
    check();
  });
  s = snap();
  s.waitTimedOut = !waitDone(s);
  return s;
}`;
const state = async (opts = {}) => parse(await P.browser_evaluate({ function: makeStateFn(opts) }));
const click = (target, element) => P.browser_click({ target, element });

async function prepareDeal() {
  // Fresh browser sessions show <StartScreen> first; dismiss it before reading game state.
  const hasStart = parse(await P.browser_evaluate({
    function: `() => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Zacznij grę')`
  }));
  if (hasStart === true) await click('button:has-text("Zacznij grę")', 'Zacznij grę');
  let s = await state();
  // A previous deal ending on the scored screen must be reset before playing the next one.
  if (s?.result) {
    await click('.result button:has-text("Nowe rozdanie")', 'Nowe rozdanie');
    s = await state({ waitFor: 'fresh-deal', timeout: 6000 });
  }
  return s;
}

async function playDeal(maxSteps = 80) {
  const log = [];
  let s = await prepareDeal();
  for (let step = 0; step < maxSteps; step++) {
    if (!s || !s.ready) { log.push({ step, stuck: 'not ready' }); break; }
    if (s.result) return { log, result: s.result, score: s.score, session: s.session, header: s.header };
    if (s.review) {
      await click('.review button', 'Dalej');
      log.push({ step, phase: 'review' });
      s = await state();
      continue;
    }
    let choice;
    if (s.bids.length > 0) {
      let hs = s;
      let hintClicked = false;
      if (!s.hintDisabled) {
        await click('button:has-text("Podpowiedź")', 'Podpowiedź');
        hs = await state({ waitFor: 'hint', phase: 'auction' });
        hintClicked = true;
      }
      const hinted = hs?.bids.find(b => b.hint && !b.d)?.t;
      choice = hinted ?? hs?.bids.find(b => b.t === 'Pas' && !b.d)?.t;
      if (choice) await click(`.bidding-box button:text-is("${choice}")`, `bid ${choice}`);
      const hintFallback = hintClicked && !hinted ? (hs?.waitTimedOut ? 'timeout' : 'error') : undefined;
      log.push({
        step,
        phase: 'auction',
        choice,
        legal: s.bids.filter(b => !b.d).map(b => b.t),
        hint: hs?.hint?.slice(0, 100) || undefined,
        ...(hintFallback ? { hintFallback } : {})
      });
    } else {
      const playable = Object.values(s.seats).filter(h => h && h.playable.length > 0).flatMap(h => h.playable);
      let hs = s;
      let hintClicked = false;
      if (!s.hintDisabled) {
        await click('button:has-text("Podpowiedź")', 'Podpowiedź');
        hs = await state({ waitFor: 'hint', phase: 'play' });
        hintClicked = true;
      }
      choice = hs?.suggested ?? playable[0];
      if (choice) await click(`button.card[aria-label="${choice}"]`, `card ${choice}`);
      const hintFallback = hintClicked && !hs?.suggested ? (hs?.waitTimedOut ? 'timeout' : 'error') : undefined;
      log.push({
        step,
        phase: 'play',
        choice,
        playable: playable.length,
        hint: hs?.hint?.slice(0, 80) || undefined,
        ...(hintFallback ? { hintFallback } : {})
      });
    }
    if (!choice) { log.push({ step, stuck: 'no legal choice' }); break; }
    s = await state();
  }
  return { log, result: null, score: null, session: null, header: null };
}

// Override to 1 when stopping after one deal or inspecting mid-run.
const DEAL_COUNT = 2;
const deals = [];
for (let i = 0; i < DEAL_COUNT; i++) {
  const deal = await playDeal();
  deals.push(deal);
  if (!deal.result) break;
}
const consoleWarnings = parse(await P.browser_console_messages({ level: 'warning' }));
return { deals, consoleWarnings };
