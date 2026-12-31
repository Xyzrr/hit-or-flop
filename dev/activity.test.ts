import { convexTest } from 'convex-test';
import { afterEach, expect, test, vi } from 'vitest';
import { internal } from '../convex/_generated/api';
import schema from '../convex/schema';
import { medianPlaytime } from '../convex/activity';

const modules = import.meta.glob('../convex/**/*.*s');
const reviews = (...times: number[]) => times.map(playtime_forever => ({ author: { playtime_forever } }));
afterEach(() => vi.unstubAllGlobals());

test('median excludes missing minutes and keeps minutes below an hour', () => {
  expect(medianPlaytime([{}, ...reviews(0, -1, 3)])).toEqual({ play: null, size: 2 });
  expect(medianPlaytime(reviews(500, 0, 23)).play).toBe(23 / 60);
  expect(medianPlaytime(reviews(3000, 120, 60, 12)).play).toBe(1.5);
});

test.each([false,true])('old rows enter the queue, zero counts survive, failed reviews preserve prior values (%s)', async failed => {
  const t = convexTest(schema, modules);
  const id = await t.run(ctx => ctx.db.insert('answers', { app:'123', n:80, pct:90, after:'', langs:[], play:9, week:35, now:12 }));
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('CurrentPlayers')) return Response.json({ response:{ player_count:0, result:1 } });
    if (failed) return new Response('', {status:429});
    return Response.json({response:{ reviews:reviews(150,80,400) }});
  });
  await t.action(internal.activity.refresh, {});
  expect(await t.run(ctx => ctx.db.get(id))).toMatchObject({ n:80, week:35, now:0, playersAt:expect.any(Number), play:failed ? 9 : 2.5 });
  expect(await t.query(internal.activity.pending, {})).toEqual([]);
  expect(await t.query(internal.activity.coverage, {})).toMatchObject({attempted:1,players:1,medians:failed?0:1});
});
