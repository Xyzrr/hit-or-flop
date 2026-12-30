import { el } from './dom.js';

export function curve(score, bins, estimated = false) {
  const chart = el('div', 'distribution');
  const at = score / 5;
  // Smooth only the drawing. The percentage uses the original bins and excludes ties.
  const heights = Array.from({ length: 121 }, (_, i) =>
    bins?.reduce((sum, n, j) => sum + n * Math.exp(-0.5 * ((i - j) / 8) ** 2), 0) ?? 0);
  const peak = Math.max(...heights) || 1;
  const y = i => 96 - 88 * heights[i] / peak;
  const line = heights.map((_, i) => i * 5 + ',' + y(i).toFixed(2)).join(' ');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 600 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<defs><linearGradient id="scoreFill" x2="0" y2="1">
    <stop stop-color="#279e91" stop-opacity=".36"/><stop offset="1" stop-color="#279e91" stop-opacity=".04"/>
    </linearGradient></defs>
    <polygon points="0,96 ${line} 600,96" fill="url(#scoreFill)"/>
    <polyline points="${line}" fill="none" stroke="var(--actual)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`;
  chart.append(svg);
  const marker = el('div', 'scoreMarker');
  marker.style.left = score / 6 + '%';
  marker.style.top = y(at) + '%';
  chart.append(marker);
  for (let i = 0; i <= 600; i += 100) {
    if (Math.abs(i - score) < 60) continue;
    const tick = el('span', '', i);
    tick.style.left = i / 6 + '%';
    chart.append(tick);
  }
  const you = el('b', '', 'You');
  you.style.left = score / 6 + '%';
  chart.append(you);
  const note = el('p', 'standing');
  if (bins) {
    const total = bins.reduce((a, b) => a + b, 0);
    const lower = bins.slice(0, at).reduce((a, b) => a + b, 0);
    const pct = lower === total ? 100 : Math.min(99, Math.round(lower * 100 / total));
    note.textContent = estimated ? `Estimated to beat ${pct}% of scores` : `Higher than ${pct}% of other Daily scores`;
  } else note.textContent = 'Waiting for more scores';
  const figure = el('div', 'scoreCurve');
  figure.append(chart, note);
  return figure;
}
