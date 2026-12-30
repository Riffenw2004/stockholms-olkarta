// The reveal as a timeline: which card turns when, and which scene is on screen. All phones follow the server's clock.
// The card order comes from the totals only, so it says nothing about who voted what.
export function timeline({ yes, no, bad, exposed = [], void: isVoid }, round) {
  if (isVoid) return { cards: [], flips: [], scenes: [[0, 'void']] };
  const n = yes + no, few = Math.min(yes, no), out = exposed.length, cards = Array(n).fill(yes >= no);
  if (out) cards.forEach((_, i) => { cards[i] = (bad === 'yes') === (i >= n - out); }); // the exposed cards always turn last
  else for (let j = 0; j < few; j++) cards[(Math.floor((j + .5) * n / few) + round) % n] = yes < no;
  const step = Math.max(200, Math.min(480, 2800 / n)), stop = out ? n - out : few ? n : n - 1; // hold the room's breath before the first exposed card, and before the last one of a unanimous vote
  const flips = cards.map((_, i) => 1300 + i * step + (i >= stop ? 1500 : 0)), end = flips.at(-1);
  return { cards, flips, scenes: out ? [[0, 'tally'], [end + 1300, 'disagreed'], [end + 3500, 'name'], [end + 7300, 'verdict']] : [[0, 'tally'], [end + 900, 'none']] };
}
export const sceneAt = (tl, t) => tl.scenes.findLast(([at]) => at <= t)[1];
export const nextMoment = (tl, t) => Math.min(...[...tl.flips, ...tl.scenes.map(s => s[0])].filter(x => x > t));
