// Each title gets one primary topic. Only fixed labels can reach the player.
const labels = {
  patch: 'game updates', diary: 'development updates', festival: 'festivals and showcases',
  playtest: 'playtests', demo: 'demos', trailer: 'trailers', community: 'community events',
  discord: 'Discord', launch: 'release plans', crowdfunding: 'crowdfunding', platform: 'platform support',
};
export const topics = [...Object.keys(labels), 'unknown'];

export function characterize(input, classifications = []) {
  const { announcements, recordedPosts, possiblyTruncated } = input;
  if (!announcements?.length || announcements.length !== recordedPosts) return;
  const votes = new Map();
  for (const { id, topic } of classifications) {
    // Duplicate labels for a single post are ambiguous, even when they agree.
    votes.set(id, votes.has(id) || !Object.hasOwn(labels, topic) ? 'unknown' : topic);
  }
  const audit = announcements.map(post => ({ ...post, topic: post.title ? votes.get(post.id) ?? 'unknown' : 'unknown' }));
  const counts = new Map();
  for (const { topic } of audit) {
    if (topic !== 'unknown') counts.set(topic, (counts.get(topic) ?? 0) + 1);
  }
  const ranked = [...counts].sort((a,b) => b[1] - a[1]);
  const [first, second] = ranked;
  if (!first) return { audit };
  const total = (possiblyTruncated ? 'at least ' : '') + recordedPosts;
  const intro = total + ' pre-launch Steam ' + (recordedPosts === 1 ? 'post' : 'posts');
  const list = new Intl.ListFormat('en').format(ranked.slice(0, 3).map(([key]) => labels[key]));
  let text;
  if (possiblyTruncated) {
    text = (recordedPosts === 1 ? 'There was ' : 'There were ') + intro + ', including coverage of ' + list + '.';
  } else if (first[1] === recordedPosts) {
    text = (recordedPosts === 1 ? 'The only' : recordedPosts === 2 ? 'Both' : 'All ' + recordedPosts) + ' pre-launch Steam ' +
      (recordedPosts === 1 ? 'post' : 'posts') + ' covered ' + list + '.';
  } else if (recordedPosts <= 4 || first[1] === 1) {
    text = 'Topics across the ' + intro + ' included ' + list + '.';
  } else {
    text = 'Of ' + intro + ', ' + first[1] + ' focused on ' + labels[first[0]] +
      (second?.[1] > 1 ? ' and ' + second[1] + ' on ' + labels[second[0]] : '') + '.';
  }
  return { text, audit };
}
