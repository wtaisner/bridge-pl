# QA assertion points

Check these at the indicated phase; record expected vs actual plus `file:line` for every mismatch.

1. **Start / auction**
   - Only legal SAYC calls enabled (Pas, Kontra, Rekontra, 1♣–7NT); „Kontra” vs own bids disabled, „Rekontra” allowed for both members of a doubled partnership.
   - Bid descriptions on hover and auction history explanations; hint text matches hand; dealer rotates N→E→S→W.
2. **Opening lead / dummy**
   - Dummy hidden until opening lead; NS declarer → human controls South + dummy, EW declarer → only South.
3. **Trick play**
   - Only legal cards are clickable (`button.card`); follow suit enforced; voids allow ruff/discard; trick winner and `.trick__slot--winner` correct; last-trick panel shows 4 cards with winner.
   - „Cofnij” works for card/trick during play and is disabled during `awaitingNext` and on the scored screen.
4. **Scoring / end state**
   - Contract made/defeated, undertricks/overtricks, double/redouble multipliers, part-game/game/slam bonuses, session score tally; „Nowe rozdanie” resets undo/hint/last-trick state.
5. **Reliability / a11y**
   - No UI freeze during bot Web Worker calls; 0 console errors/warnings (except known missing `/favicon.ico`); Polish labels, large type, high contrast, accessible names on interactive elements, whitespace in hand labels.

## Report format
Per finding: steps to reproduce (hands + auction if relevant), expected vs actual, likely `file:line`, artifact path (trace/video/snapshot). Finish with deals completed and passed/failed/inconclusive counts.
