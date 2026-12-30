// A tiny escaping template and an in-place DOM patcher. Patching keeps running animations and focus alive when live updates arrive.
class Raw { constructor(s) { this.s = s; } }
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const out = v => v == null || v === false || v === true ? '' : Array.isArray(v) ? v.map(out).join('') : v instanceof Raw ? v.s : esc(v);
export const h = (s, ...v) => new Raw(s.reduce((a, x, i) => a + out(v[i - 1]) + x));

export function patch(root, raw) {
  const t = document.createElement('template'); t.innerHTML = raw.s.replace(/>\s+</g, '><').trim();
  children(root, t.content);
}
function children(a, b) {
  const next = [...b.childNodes];
  next.forEach((n, i) => {
    const o = a.childNodes[i];
    if (!o) a.append(n);
    else if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName || o.dataset?.k !== n.dataset?.k) o.replaceWith(n); // a new data-k means a new screen: replace, so it animates in
    else if (n.nodeType === 3) { if (o.data !== n.data) o.data = n.data; }
    else {
      for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      if (o.nodeName === 'INPUT') { if (o !== document.activeElement && o.value !== n.value) o.value = n.value; } else children(o, n);
    }
  });
  while (a.childNodes.length > next.length) a.lastChild.remove();
}
