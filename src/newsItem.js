/* News stories open inside StarLoop (with a small "Read on <publisher>" link to credit the source). The tapped story is kept for this
   browser session and shown by the /news/:id page. */
const PREFIX = 'starloop:news:';

export function newsId(url) {
  let h = 0;
  for (const c of String(url)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
}

/** Remember the story (and its star, if any) and open the StarLoop story page. */
export function openNews(nav, item, star) {
  const id = newsId(item.url || item.title);
  try { sessionStorage.setItem(PREFIX + id, JSON.stringify({ ...item, star: star || item.star || null })); } catch {}
  nav(`/news/${id}`);
}

export function readNews(id) {
  try { return JSON.parse(sessionStorage.getItem(PREFIX + id)); } catch { return null; }
}
