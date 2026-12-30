// Share the legend, order and colors between the review chart and the parade.
const colors = ['#237c75', '#e49c30', '#934466', '#6378aa'];
export function languageGroups(langs = [], count = 0) {
  const rows = [...langs].sort((a, b) => (a.name === 'Other') - (b.name === 'Other') || b.share - a.share);
  if (rows.length > 4) {
    const rest = rows.splice(3);
    rows.push({ name: 'Other', share: rest.reduce((sum, x) => sum + x.share, 0) });
  }
  const sum = rows.reduce((s, r) => s + r.share, 0);
  let end = 0, share = 0;
  return rows.map((row, i) => {
    const start = end;
    share += row.share;
    end = Math.round(count * share / sum);
    return { ...row, start, end, color: row.name === 'Other' ? '#948796' : colors[i] };
  });
}
