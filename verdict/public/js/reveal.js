// The reveal as a timeline: which card turns when, and which scene is on screen. All phones follow the server's clock.
// The card order comes from the totals only, so it says nothing about who voted what.
export function timeline({ yes, no, outlier, duel, void: isVoid }, round) {
  if (isVoid) return { cards: [], flips: [], scenes: [[0, 'void']] };
  const n = yes + no, few = Math.min(yes, no), lone = few === 1 && !duel, major = yes >= no, cards = Array(n).fill(major);
  if (few === 1) cards[n - 1] = !major; // the lone card always turns last
  else for (let j = 0; j < few; j++) cards[(Math.floor((j + .5) * n / few) + round) % n] = !major;
  const step = Math.max(200, Math.min(480, 2800 / n)), hold = few <= 1 ? 1500 : 0; // unanimous or 1 against the rest: both stop before the last card
  const flips = cards.map((_, i) => 1300 + i * step + (i === n - 1 ? hold : 0)), end = flips.at(-1);
  if (!outlier) return { cards, flips, scenes: [[0, 'tally'], [end + 900, 'none']] };
  const spin = lone ? 0 : SPIN; // somebody has to be picked: the names spin first
  return { cards, flips, scenes: [[0, 'tally'], [end + 1300, 'disagreed'], ...(spin ? [[end + 3500, 'spin']] : []), [end + 3500 + spin, 'name'], [end + 7300 + spin, 'verdict']] };
}
export const SPIN = 3000;
/** Which name the roulette shows t ms in: fast at first, then slower. The order says nothing about the votes. */
export const spinAt = t => { let i = 0; for (let at = 0, gap = 70; at + gap <= t; at += gap, gap *= 1.09) i++; return i; };
export const sceneAt = (tl, t) => tl.scenes.findLast(([at]) => at <= t)[1];
export const nextMoment = (tl, t) => Math.min(...[...tl.flips, ...tl.scenes.map(s => s[0])].filter(x => x > t));
