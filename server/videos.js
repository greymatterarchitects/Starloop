/* Official film videos from the YouTube Data API (free key: YOUTUBE_API_KEY). Videos are never downloaded:
   the app plays them in YouTube's own player. Titles stay as the channel wrote them.
   Cost: about 1 unit per channel per hour, of 10,000 free units a day. */
import { cached, limiter, within } from './util.js';

const KEY = process.env.YOUTUBE_API_KEY || '';
export const videosOn = () => !!KEY;
// Checked by hand on 30 Dec 2026. A channel is used only if YouTube reports the expected name and 200,000+ subscribers.
export const CHANNELS = {
  'UCq-Fj5jknLsUf-MWSy4_brA': 'T-Series', UCbTLwN10NoCU4WDzLf1JMOA: 'YRF', 'UCGdHCtXEzkCB7-g_NXYZPcw': 'Dharma Productions',
  UCP3O9A8Cy9eyyRJf6pZSsWQ: 'Zee', 'UCFFbwnve3yF62-tVXkTyHqg': 'Zee Music', UCjJKg01HAP01xCLVhDmnLhw: 'Red Chillies',
  'UCKZSn5C-RzrLjuWJF8wWiDw': 'Mythri', UCnJjcn5FrgrOEp5_N45ZLEQ: 'T-Series Telugu', UCA7gwgLgmCZ8DSmdf2bhb8g: 'Lyca',
  UCBnxEdpoZwstJqC1yZpOjRA: 'Sun TV', UCo2r1S9iXJshkeV9v_ZDicw: 'Sun Pictures', UCarJoVXH0T2pdtcHBu9J8Bw: 'Hombale',
  UChRi1dpwnsZcIo1LSwzY0Iw: 'Muzik247', UCiJfiEg1FImWsVuEu0L8X6Q: 'Geetha Arts', UCmse5JbKneJqVyerfhDVYvQ: 'UV Creations',
  'UCme6XJ0pNj-zyVyYkAJikxw': 'Haarika', UC2woPAI_KMAR25R_oezEQqw: 'Sithara', UC4zWG9LccdWGUlF77LZ8toA: 'Prime Video',
  UC0PTktRYpZXb6On0_zFKWIg: 'JioHotstar', UC3ar28GS6o1p0m_wabfk2zw: 'Pen', 'UCn9BuiRZGR_tPM2GGT4jN-w': 'Excel',
  'UC-LOdiPoxninevJ0DkleCLg': 'Maddock', UCWOA1ZGywLbqmigxE4Qlvuw: 'Netflix', UCjmJDM5pRKbUlVIzDYYWb6g: 'Warner Bros',
  'UCvC4D8onUfXzvjTOM-dBfEA': 'Marvel', UCq0OueAsdxH6b8nyAspwViw: 'Universal', UCz97F7dMxBNOfGYu3rx8aCw: 'Sony Pictures',
  UCF9imwPMSGz4Vq1NiTWCC7g: 'Paramount', 'UC2-BeLxzUBSs0uSrmzWhJuQ': '20th Century', UCuPivVjnfNo4mb3Oog_frZg: 'A24',
};
const lim = limiter(5);
const api = (path, params) => lim(async () => {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, { headers: { 'X-Goog-Api-Key': KEY }, signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`YouTube ${path} HTTP ${r.status}`);
  return (await r.json()).items || [];
});
const squash = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

const channels = () => cached('yt:channels:v1', 7 * 86400_000, async () => (await api('channels', { part: 'snippet,contentDetails,statistics', id: Object.keys(CHANNELS).join(','), maxResults: '50' }))
  .filter((c) => squash(c.snippet.title).includes(squash(CHANNELS[c.id])) && Number(c.statistics?.subscriberCount) >= 200_000)
  .map((c) => ({ name: c.snippet.title, uploads: c.contentDetails.relatedPlaylists.uploads })));

export function videos() {
  if (!KEY) return Promise.resolve([]);
  return cached('yt:videos:v1', 60 * 60_000, async () => {
    const lists = await Promise.allSettled((await channels()).map((c) => api('playlistItems', { part: 'contentDetails', playlistId: c.uploads, maxResults: '20' })));
    const ids = lists.flatMap((l) => (l.status === 'fulfilled' ? l.value.map((v) => v.contentDetails.videoId) : []));
    if (!ids.length) throw new Error('YouTube: no videos');
    const groups = [];
    for (let i = 0; i < ids.length; i += 50) groups.push(ids.slice(i, i + 50));
    const since = Date.now() - 30 * 86400_000;
    // Only public videos their owners allow to be embedded, and not ones made for children.
    return (await Promise.all(groups.map((g) => api('videos', { part: 'snippet,status', id: g.join(',') })))).flat()
      .filter((v) => v.status.embeddable && v.status.privacyStatus === 'public' && !v.status.madeForKids && Date.parse(v.snippet.publishedAt) > since)
      .map((v) => ({
        title: v.snippet.title, url: `https://www.youtube.com/watch?v=${v.id}`,
        source: v.snippet.channelTitle, publishedAt: v.snippet.publishedAt, summary: '', image: null, video: { id: v.id },
      })).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  });
}
/** Newest official videos that name a star. */
export async function starVideos(names, mentions, limit = 2) {
  const all = await within(videos(), 1500, []);
  return all.filter((v) => mentions(v.title, names)).slice(0, limit);
}
