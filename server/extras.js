// Fan levels, achievements, frames, titles, stickers, photo albums, club wars, city & college boards,
// squads, weekly contests, daily digest, leaderboards, film pages and the creator program.
// Routes are added to the fan router (/api/fans/...), sharing its database and sign-in.
import crypto from 'node:crypto';
import { core, fanRouter, hooks, weeklyArt } from './fans.js';
import { findStar, industryStars, allStars } from './wiki.js';
import { news } from './news.js';
import { birthdays, boxOffice, starFacts } from './facts.js';
import { cached, within } from './util.js';

const { route, authed, need, clean, starKey, notify, fanScores, publicUser, save, newId, now, todayIST, weekKey, weekStart, IST } = core;
const D = () => core.db;
const nameOf = (star) => D().clubs[star]?.starName || D().posts.find((p) => p.starId === star && p.starName)?.starName || star.replace(/_/g, ' ').replace(/ \(.*\)$/, '');
const imageOf = (star) => D().clubs[star]?.starImage || D().posts.find((p) => p.starId === star && p.starImage)?.starImage || null;
const firstName = (n) => String(n || '').split(' ')[0];

/* ---------- standings: every fan's points and rank in every club (memoised briefly) ---------- */
let memo = { at: 0, ver: null, data: null };
function standings() {
  if (memo.data && Date.now() - memo.at < 5000) return memo.data;
  const db = D();
  const stars = new Set([...Object.keys(db.clubs), ...db.posts.map((p) => p.starId), ...Object.values(db.checkins).map((c) => c.starId),
    ...Object.keys(db.cityVotes || {}), ...Object.values(db.campaigns || {}).map((c) => c.starId)].filter(Boolean));
  const byUser = new Map(), byStar = new Map();
  for (const star of stars) {
    const all = fanScores(star);
    byStar.set(star, all);
    all.forEach((f, i) => {
      const id = f.user?.id; if (!id) return;
      const u = byUser.get(id) || { total: 0, clubs: [] };
      u.total += f.points;
      u.clubs.push({ starId: star, starName: nameOf(star), starImage: imageOf(star), rank: i + 1, of: all.length, points: f.points });
      byUser.set(id, u);
    });
  }
  byUser.forEach((u) => u.clubs.sort((a, b) => b.points - a.points));
  memo = { at: Date.now(), data: { byUser, byStar } };
  return memo.data;
}
const pointsOf = (uid) => standings().byUser.get(uid) || { total: 0, clubs: [] };
const clubBoard = (star) => standings().byStar.get(star) || fanScores(star);

/* ---------- levels & titles ---------- */
const levelOf = (pts) => 1 + Math.floor(Math.sqrt(pts / 5));
const levelAt = (lv) => 5 * (lv - 1) ** 2;
const TITLE_TIERS = [[1, 'Fan'], [5, 'Warrior'], [10, 'Guardian'], [20, 'Commander'], [35, 'Legend']];

/* ---------- stickers ---------- */
const STICKERS = [
  ['clap', '👏', 'Whistle Clap', 'common'], ['popcorn', '🍿', 'Popcorn Bucket', 'common'], ['ticket', '🎟️', 'Golden Ticket', 'common'], ['heart', '💖', 'Fan Heart', 'common'],
  ['fire', '🔥', 'Mass Fire', 'common'], ['star', '⭐', 'Star Power', 'common'], ['camera', '📸', 'Paparazzi', 'common'], ['film', '🎞️', 'Film Reel', 'common'],
  ['mic', '🎤', 'Audio Launch', 'common'], ['drum', '🥁', 'Theatre Drums', 'common'], ['cake', '🎂', 'Birthday Cake', 'common'], ['confetti', '🎉', 'Confetti Blast', 'common'],
  ['glasses', '🕶️', 'Swag Shades', 'rare'], ['lion', '🦁', 'Lion Walk', 'rare'], ['bike', '🏍️', 'Hero Entry', 'rare'], ['sword', '⚔️', 'Climax Fight', 'rare'],
  ['rocket', '🚀', 'Box Office Rocket', 'rare'], ['clapper', '🎬', 'First Shot', 'rare'], ['trophy', '🏆', 'Blockbuster Trophy', 'epic'], ['crown', '👑', 'Box Office King', 'epic'],
  ['gem', '💎', 'Diamond Fan', 'epic'], ['comet', '☄️', 'Comet Entry', 'epic'], ['phoenix', '🐦‍🔥', 'Phoenix Rise', 'legendary'], ['galaxy', '🌌', 'Galaxy Star', 'legendary'],
].map(([id, emoji, label, rarity]) => ({ id, emoji, label, rarity }));
const RARITY_WEIGHT = { common: 60, rare: 28, epic: 10, legendary: 2 };

function stickerBook(uid) { return ((D().stickers ||= {})[uid] ||= { items: {}, last: null }); }
function drawSticker() {
  const roll = Math.random() * 100;
  const rarity = roll < 2 ? 'legendary' : roll < 12 ? 'epic' : roll < 40 ? 'rare' : 'common';
  const pool = STICKERS.filter((s) => s.rarity === rarity);
  return pool[crypto.randomInt(pool.length)];
}

/* ---------- what a fan has done (for achievements, frames, superfan) ---------- */
function facts(uid) {
  const db = D();
  const w = core.wallet(uid);
  w.best = Math.max(w.best || 0, w.streak || 0);
  const posts = db.posts.filter((p) => p.userId === uid);
  const st = pointsOf(uid);
  const contestTop = Object.values(db.posts).some((p) => p.userId === uid && ['art', 'meme', 'edit'].includes(p.kind) && (p.artVotes || []).length >= 1
    && weeklyArt(p.starId, Math.round((weekStart(0, new Date(p.at).getTime()).getTime() - weekStart(0).getTime()) / (7 * 864e5)), p.kind).slice(0, 3).some((x) => x.id === p.id)
    && new Date(p.at) < weekStart(0));
  const squadsOwned = Object.values(db.squads || {}).filter((s) => s.owner === uid);
  return {
    points: st.total, level: levelOf(st.total), clubs: st.clubs,
    votes: Object.values(db.battles).filter((b) => b.votes[uid]).length,
    streak: w.streak || 0, bestStreak: w.best,
    posts: posts.length,
    comments: db.posts.reduce((n, p) => n + p.comments.filter((c) => c.userId === uid).length, 0),
    joined: Object.values(db.clubs).filter((c) => c.members.includes(uid)).length,
    invites: core.inviteStats(uid).active,
    fdfs: Object.values(db.checkins).filter((c) => c.fans[uid]?.fdfs).length,
    starsEarned: w.ledger.filter((l) => l.amount > 0 && l.kind !== 'refund').reduce((a, l) => a + l.amount, 0),
    stickers: Object.keys(stickerBook(uid).items).length,
    albumDone: Object.values(db.albums?.[uid] || {}).some((a) => a.n >= ALBUM_SIZE),
    top10: st.clubs.some((c) => c.rank <= 10 && c.points > 0),
    captain: st.clubs.some((c) => c.rank === 1 && c.points > 0),
    contestTop,
    squadLeader: squadsOwned.some((s) => s.members.length >= 5),
  };
}

const ACHIEVEMENTS = [
  ['first-vote', 'First Vote', 'Vote in a Star vs Star battle', 'vote', (f) => f.votes, 1],
  ['voter-100', 'Ballot Boss', 'Vote in 100 battles', 'vote', (f) => f.votes, 100],
  ['streak-7', 'On a Roll', '7-day check-in streak', 'flame', (f) => f.bestStreak, 7],
  ['streak-30', 'Unstoppable', '30-day check-in streak', 'flame', (f) => f.bestStreak, 30],
  ['posts-10', 'Storyteller', 'Share 10 posts', 'pen', (f) => f.posts, 10],
  ['comments-50', 'Voice of the Fans', 'Write 50 comments', 'message', (f) => f.comments, 50],
  ['clubs-5', 'Club Hopper', 'Join 5 fan clubs', 'users', (f) => f.joined, 5],
  ['invite-3', 'Squad Builder', 'Bring 3 active friends', 'users', (f) => f.invites, 3],
  ['fdfs-1', 'FDFS Gang', 'Go first day, first show', 'ticket', (f) => f.fdfs, 1],
  ['stars-1000', 'Star Collector', 'Earn 1,000 Stars', 'star', (f) => f.starsEarned, 1000],
  ['stickers-10', 'Sticker Hunter', 'Collect 10 different stickers', 'sticker', (f) => f.stickers, 10],
  ['album', 'Album Complete', 'Unlock a full star photo album', 'image', (f) => (f.albumDone ? 1 : 0), 1],
  ['level-10', 'Level 10', 'Reach fan level 10', 'zap', (f) => f.level, 10],
  ['top-10', 'Top 10 Fan', 'Reach the Top 10 of any club', 'crown', (f) => (f.top10 ? 1 : 0), 1],
  ['contest', 'Contest Winner', 'Finish top 3 in a weekly contest', 'trophy', (f) => (f.contestTop ? 1 : 0), 1],
].map(([id, label, desc, icon, get, goal]) => ({ id, label, desc, icon, get, goal }));
const achievementsOf = (f) => ACHIEVEMENTS.map((a) => { const have = a.get(f); return { id: a.id, label: a.label, desc: a.desc, icon: a.icon, have: Math.min(have, a.goal), goal: a.goal, done: have >= a.goal }; });

const FRAMES = [
  ['sunset', 'Sunset', () => true, 'Everyone'],
  ['gold', 'Gold', (f) => f.level >= 10, 'Reach level 10'],
  ['flame', 'Flame', (f) => f.bestStreak >= 30, '30-day streak'],
  ['crown', 'Crown', (f) => f.captain, '#1 fan of any club'],
  ['artist', 'Artist', (f) => f.contestTop, 'Top 3 in a weekly contest'],
  ['holo', 'Holo', (f) => f.superfan, 'Verified superfan'],
  ['squad', 'Squad', (f) => f.squadLeader, 'Lead a squad of 5+'],
].map(([id, label, ok, how]) => ({ id, label, ok, how }));

function isSuperfan(u, f) {
  const days = (Date.now() - new Date(u.createdAt).getTime()) / 864e5;
  return days >= 14 && (f.level >= 15 || f.clubs.some((c) => c.rank <= 10 && c.points >= 200));
}
function titlesOf(f) {
  const tiers = TITLE_TIERS.filter(([min]) => f.level >= min).map(([, t]) => t);
  const list = ['StarLoop Fan'];
  f.clubs.slice(0, 3).forEach((c) => tiers.forEach((t) => list.push(`${firstName(c.starName)} ${t}`)));
  return [...new Set(list)];
}
function memberNo(uid) {
  const ids = Object.values(D().users).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map((u) => u.id);
  return ids.indexOf(uid) + 1;
}

function statusOf(uid) {
  const u = D().users[uid];
  const f = facts(uid);
  f.superfan = isSuperfan(u, f);
  if (!!u.superfan !== f.superfan) { u.superfan = f.superfan; save(); }
  const ach = achievementsOf(f);
  const frames = FRAMES.map((x) => ({ id: x.id, label: x.label, how: x.how, unlocked: x.ok(f) }));
  const titles = titlesOf(f);
  const book = stickerBook(uid);
  const lv = f.level;
  return {
    id: uid, name: u.name, avatar: u.avatar, handle: u.handle, createdAt: u.createdAt, memberNo: memberNo(uid),
    points: f.points, level: lv, levelFrom: levelAt(lv), levelTo: levelAt(lv + 1),
    streak: f.streak, bestStreak: f.bestStreak, superfan: f.superfan, creator: !!u.creator,
    clubs: f.clubs.slice(0, 12).map((c) => ({ ...c, pct: c.of ? Math.max(1, Math.ceil((c.rank / c.of) * 100)) : 100 })),
    achievements: ach, frames, titles,
    style: { frame: u.style?.frame || 'sunset', title: u.style?.title || titles[0], theme: u.style?.theme || null, pins: u.style?.pins || [] },
    stickers: { have: book.items, canOpen: book.last !== todayIST(), all: STICKERS },
  };
}

/* ---------- daily digest & weekly newsletter reminders (stored alerts, at most once a day/week) ---------- */
function remind(uid) {
  const db = D();
  const hourIST = new Date(Date.now() + IST).getUTCHours();
  db.digestSent ||= {}; db.weeklySent ||= {};
  void hourIST;
  const top = pointsOf(uid).clubs[0];
  if (top && db.weeklySent[uid] !== weekKey()) {
    db.weeklySent[uid] = weekKey();
    notify(uid, 'weekly', `Last week in ${top.starName}’s club: see the top fans, war result and contest winners.`, `/star/${encodeURIComponent(top.starId)}?zone=week`);
    save();
  }
}

fanRouter.get('/me/status', route((req) => { const uid = authed(req); remind(uid); return statusOf(uid); }));

fanRouter.post('/me/style', route((req) => {
  const uid = authed(req), u = D().users[uid], s = statusOf(uid), b = req.body || {};
  const style = { ...(u.style || {}) };
  if (b.frame !== undefined) { need(s.frames.some((f) => f.id === b.frame && f.unlocked), 'That frame is still locked'); style.frame = b.frame; }
  if (b.title !== undefined) { need(s.titles.includes(b.title), 'That title is still locked'); style.title = b.title; }
  if (b.theme !== undefined) {
    style.theme = b.theme ? { starId: starKey(b.theme.starId), name: clean(b.theme.name, 80), image: clean(b.theme.image, 500) } : null;
    if (style.theme) need(/^https:\/\/upload\.wikimedia\.org\//.test(style.theme.image) || !style.theme.image, 'Pick a star photo');
  }
  if (b.pins !== undefined) {
    need(Array.isArray(b.pins) && b.pins.length <= 3, 'Pin up to 3 achievements');
    need(b.pins.every((id) => s.achievements.some((a) => a.id === id && a.done)), 'Only unlocked achievements can be pinned');
    style.pins = b.pins;
  }
  u.style = style;
  save();
  return statusOf(uid);
}));

fanRouter.post('/stickers/open', route((req) => {
  const uid = authed(req), book = stickerBook(uid);
  need(book.last !== todayIST(), 'You already opened today’s pack. Come back tomorrow!');
  const s = drawSticker();
  book.items[s.id] = (book.items[s.id] || 0) + 1;
  book.last = todayIST();
  save();
  return { sticker: s, fresh: book.items[s.id] === 1, status: statusOf(uid) };
}));

/* Shown on every fan profile. */
hooks.profile = (uid) => {
  const u = D().users[uid], f = facts(uid);
  f.superfan = isSuperfan(u, f);
  const ach = achievementsOf(f).filter((a) => a.done);
  const pins = (u.style?.pins || []).map((id) => ach.find((a) => a.id === id)).filter(Boolean);
  const roles = f.clubs.filter((c) => c.rank <= 3 && c.points > 0).slice(0, 3).map((c) => ({ starId: c.starId, starName: c.starName, role: c.rank === 1 ? 'Captain' : 'Vice-captain' }));
  (D().mods || {}) && Object.entries(D().mods || {}).forEach(([star, list]) => { if (list.includes(uid)) roles.push({ starId: star, starName: nameOf(star), role: 'Moderator' }); });
  return {
    level: f.level, levelFrom: levelAt(f.level), levelTo: levelAt(f.level + 1), memberNo: memberNo(uid),
    superfan: f.superfan, creator: !!u.creator, theme: u.style?.theme || null, frame: u.style?.frame || null, title: u.style?.title || null,
    pinned: pins.length ? pins : ach.slice(-3), achievementsDone: ach.length, achievementsTotal: ACHIEVEMENTS.length,
    stickers: Object.keys(stickerBook(uid).items).length, roles,
  };
};

fanRouter.get('/users/:id/follows', route((req) => {
  const db = D(), id = req.params.id;
  need(db.users[id], 'Fan not found', 404);
  const following = (db.fanFollows[id] || []).map((x) => publicUser(db.users[x])).filter(Boolean);
  const followers = Object.entries(db.fanFollows).filter(([, l]) => l.includes(id)).map(([x]) => publicUser(db.users[x])).filter(Boolean);
  return { followers, following };
}));

/* ---------- club fan zone ---------- */
const ALBUM_SIZE = 12;

/** This week's club-vs-club pairings: clubs sorted by size, paired neighbour to neighbour. */
function warsFor(week = weekKey()) {
  const db = D();
  db.wars ||= {};
  if (!db.wars[week] && week === weekKey()) {
    const clubs = Object.entries(db.clubs).filter(([, c]) => c.members.length).sort((a, b) => b[1].members.length - a[1].members.length).map(([id]) => id);
    const pairs = [];
    for (let i = 0; i + 1 < clubs.length; i += 2) pairs.push([clubs[i], clubs[i + 1]]);
    db.wars[week] = pairs;
    Object.keys(db.wars).sort().slice(0, -4).forEach((k) => delete db.wars[k]);
    save();
  }
  return db.wars[week] || [];
}
const weekScore = (star, week = weekKey()) => Math.round(D().weekly?.[week]?.[star]?.total || 0);
const warSide = (star, week) => ({ id: star, name: nameOf(star), image: imageOf(star), score: weekScore(star, week) });
function warOf(star, offset = 0) {
  const week = weekKey(offset);
  const pair = warsFor(week).find((p) => p.includes(star));
  if (!pair) return null;
  const other = pair[0] === star ? pair[1] : pair[0];
  return { week, endsAt: weekStart(offset + 1).toISOString(), me: warSide(star, week), vs: warSide(other, week) };
}

function rolesIn(star) {
  const board = clubBoard(star).filter((f) => f.points > 0);
  const roles = {};
  board.slice(0, 3).forEach((f, i) => { roles[f.user.id] = i === 0 ? 'Captain' : 'Vice-captain'; });
  const votes = {};
  D().posts.filter((p) => p.starId === star && ['art', 'meme', 'edit'].includes(p.kind)).forEach((p) => { votes[p.userId] = (votes[p.userId] || 0) + (p.artVotes || []).length; });
  const creator = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  if (creator && creator[1] > 0 && !roles[creator[0]]) roles[creator[0]] = 'Creator';
  (D().mods?.[star] || []).forEach((uid) => { if (!roles[uid]) roles[uid] = 'Moderator'; });
  return roles;
}

function localBoard(star, groupOf, mine, viewer) {
  const board = clubBoard(star);
  const pts = new Map(board.map((f) => [f.user.id, f.points]));
  const counts = {};
  Object.values(groupOf).forEach((v) => { counts[v.name] = (counts[v.name] || 0) + 1; });
  const groups = Object.entries(counts).map(([name, fans]) => ({ name, fans })).sort((a, b) => b.fans - a.fans);
  const fans = mine ? Object.entries(groupOf).filter(([, v]) => v.name === mine).map(([uid]) => ({ user: publicUser(D().users[uid]), points: pts.get(uid) || 0 }))
    .filter((x) => x.user).sort((a, b) => b.points - a.points) : [];
  return { mine, myRank: mine && viewer ? fans.findIndex((f) => f.user.id === viewer) + 1 || null : null, groups: groups.slice(0, 8), fans: fans.slice(0, 5), total: fans.length };
}

function squadView(sq, viewer) {
  const pts = new Map(clubBoard(sq.starId).map((f) => [f.user.id, f.points]));
  const members = sq.members.map((uid) => ({ user: publicUser(D().users[uid]), points: pts.get(uid) || 0, week: Math.round(D().weekly?.[weekKey()]?.[sq.starId]?.fans?.[uid] || 0) }))
    .filter((m) => m.user).sort((a, b) => b.points - a.points);
  return { id: sq.id, name: sq.name, owner: sq.owner, starId: sq.starId, members, size: members.length, max: SQUAD_MAX,
    points: members.reduce((a, m) => a + m.points, 0), week: members.reduce((a, m) => a + m.week, 0), mine: !!viewer && sq.members.includes(viewer) };
}
const SQUAD_MAX = 10;
const squadsIn = (star) => Object.values(D().squads || {}).filter((s) => s.starId === star);

fanRouter.get('/club/:starId/zone', route((req) => {
  const star = starKey(req.params.starId), uid = req.uid, db = D();
  const board = clubBoard(star);
  const i = uid ? board.findIndex((f) => f.user?.id === uid) : -1;
  const cityVotes = Object.fromEntries(Object.entries(db.cityVotes?.[star] || {}).map(([k, v]) => [k, { name: v.city }]));
  const colleges = db.colleges?.[star] || {};
  const squads = squadsIn(star).map((s) => squadView(s, uid)).sort((a, b) => b.points - a.points);
  const album = db.albums?.[uid]?.[star] || { n: 0, last: null };
  const lastWeek = weekKey(-1);
  const lw = db.weekly?.[lastWeek]?.[star];
  const contest = (k, off = 0) => weeklyArt(star, off, k).filter((p) => !(uid && db.blocks?.[uid]?.includes(p.userId))).slice(0, 3).map((p) => core.postView(p, uid));
  return {
    roles: rolesIn(star),
    me: i >= 0 ? { rank: i + 1, of: board.length, points: board[i].points, pct: Math.max(1, Math.ceil(((i + 1) / board.length) * 100)), week: Math.round(db.weekly?.[weekKey()]?.[star]?.fans?.[uid] || 0) } : null,
    war: warOf(star),
    city: localBoard(star, cityVotes, uid ? cityVotes[uid]?.name : null, uid),
    college: localBoard(star, colleges, uid ? colleges[uid]?.name : null, uid),
    squads: { mine: squads.find((s) => s.mine) || null, top: squads.slice(0, 5) },
    contests: { art: contest('art'), meme: contest('meme'), edit: contest('edit') },
    album: { unlocked: Math.min(album.n, ALBUM_SIZE), size: ALBUM_SIZE, canUnlock: !!uid && album.last !== todayIST() && album.n < ALBUM_SIZE },
    weekly: {
      week: lastWeek, points: Math.round(lw?.total || 0),
      topFans: Object.entries(lw?.fans || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, p]) => ({ user: publicUser(db.users[id]), points: Math.round(p) })).filter((x) => x.user),
      posts: db.posts.filter((p) => p.starId === star && p.at >= weekStart(-1).toISOString() && p.at < weekStart(0).toISOString()).length,
      war: warOf(star, -1),
      winners: { art: contest('art', -1)[0] || null, meme: contest('meme', -1)[0] || null, edit: contest('edit', -1)[0] || null },
    },
  };
}));

fanRouter.post('/club/:starId/college', route((req) => {
  const uid = authed(req), star = starKey(req.params.starId), db = D();
  const name = core.tidy(String(req.body?.college || '').replace(/\s+/g, ' '), 60);
  need(name.length >= 3 && /^[\p{L}\p{N} .,&'()-]+$/u.test(name), 'Enter your college name');
  const list = ((db.colleges ||= {})[star] ||= {});
  const prev = list[uid];
  need(!prev || prev.name === name || Date.now() - new Date(prev.at) > 7 * 864e5, 'You can change your college once a week');
  list[uid] = { name, at: now() };
  save();
  return { ok: true };
}));

fanRouter.post('/club/:starId/album', route((req) => {
  const uid = authed(req), star = starKey(req.params.starId), db = D();
  const a = (((db.albums ||= {})[uid] ||= {})[star] ||= { n: 0, last: null });
  need(a.n < ALBUM_SIZE, 'Album complete!');
  need(a.last !== todayIST(), 'You unlocked a photo today. Come back tomorrow for the next one');
  a.n += 1; a.last = todayIST();
  save();
  return { unlocked: a.n, size: ALBUM_SIZE, canUnlock: false };
}));

/* ----- squads ----- */
fanRouter.post('/club/:starId/squads', route((req) => {
  const uid = authed(req), star = starKey(req.params.starId), db = D();
  const name = core.tidy(req.body?.name, 24);
  need(!core.nameProblem(name), 'Please pick a different squad name');
  need(name.length >= 3, 'Give your squad a name (3+ characters)');
  need(!squadsIn(star).some((s) => s.members.includes(uid)), 'You are already in a squad in this club');
  need(!squadsIn(star).some((s) => s.name.toLowerCase() === name.toLowerCase()), 'That squad name is taken');
  const sq = { id: newId(), starId: star, name, owner: uid, members: [uid], at: now() };
  (db.squads ||= {})[sq.id] = sq;
  save();
  return squadView(sq, uid);
}));
fanRouter.get('/squads/:id', route((req) => {
  const sq = D().squads?.[req.params.id];
  need(sq, 'Squad not found', 404);
  return { ...squadView(sq, req.uid), starName: nameOf(sq.starId), starImage: imageOf(sq.starId) };
}));
fanRouter.post('/squads/:id/join', route((req) => {
  const uid = authed(req), sq = D().squads?.[req.params.id];
  need(sq, 'Squad not found', 404);
  if (sq.members.includes(uid)) return squadView(sq, uid);
  need(!squadsIn(sq.starId).some((s) => s.members.includes(uid)), 'Leave your current squad in this club first');
  need(sq.members.length < SQUAD_MAX, 'This squad is full');
  sq.members.push(uid);
  notify(sq.owner, 'squad', `${D().users[uid].name} joined your squad ${sq.name}`, `/star/${encodeURIComponent(sq.starId)}?zone=squad`, uid);
  save();
  return squadView(sq, uid);
}));
fanRouter.post('/squads/:id/leave', route((req) => {
  const uid = authed(req), db = D(), sq = db.squads?.[req.params.id];
  need(sq && sq.members.includes(uid), 'You are not in this squad');
  sq.members = sq.members.filter((x) => x !== uid);
  if (!sq.members.length) delete db.squads[sq.id];
  else if (sq.owner === uid) sq.owner = sq.members[0];
  save();
  return { ok: true };
}));

/* ----- FDFS theatre check-in with a photo ----- */
fanRouter.post('/club/:starId/release/:qid/photo', route((req) => {
  const uid = authed(req), star = starKey(req.params.starId), qid = clean(req.params.qid, 20), db = D();
  const c = db.checkins[qid];
  need(c && c.starId === star && c.fans[uid], 'Mark yourself as Going first');
  const today = todayIST();
  const from = c.date ? new Date(new Date(c.date).getTime() - 864e5).toISOString().slice(0, 10) : null;
  const to = c.date ? new Date(new Date(c.date).getTime() + 3 * 864e5).toISOString().slice(0, 10) : null;
  need(process.env.STARLOOP_PARTY_ALWAYS_OPEN === '1' || (c.date && today >= from && today <= to), 'Theatre check-ins open the day before release');
  need(!c.fans[uid].photo, 'You already checked in from the theatre');
  need(req.body?.image, 'Add a photo from the theatre');
  const image = core.saveImage(req.body.image);
  c.fans[uid].photo = image;
  c.fans[uid].fdfs = c.fans[uid].fdfs || today <= c.date;
  const p = { id: newId(), starId: star, starName: c.starName || nameOf(star), starImage: c.starImage || imageOf(star), userId: uid, kind: 'post',
    text: `🎬 Theatre check-in: ${c.title}${today <= c.date ? ' · FDFS!' : ''}`, image, at: now(), likes: [], shares: {}, comments: [], checkin: qid };
  db.posts.push(p);
  core.award(uid, 'post', p.id);
  core.rankAlerts(star, p.starName);
  save();
  return { ok: true, post: core.postView(p, uid) };
}));

/* ----- films (public pages with ratings & reviews) ----- */
// Films nobody has checked in to yet: basic facts from Wikidata, so the page never dead-ends.
const wdFilm = (qid) => cached(`wdfilm:${qid}`, 7 * 86400_000, async () => {
  const r = await fetch(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { headers: { 'User-Agent': 'StarLoop/1.0 (fan app)' }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) return null;
  const e = (await r.json()).entities?.[qid];
  if (!e) return null;
  const date = e.claims?.P577?.map((c) => c.mainsnak?.datavalue?.value?.time).filter(Boolean).sort()[0];
  return { title: e.labels?.en?.value || qid, description: e.descriptions?.en?.value || '', date: date ? date.slice(1, 11).replace(/-00/g, '-01') : null };
});
fanRouter.get('/film/:qid', route(async (req, res) => {
  const qid = clean(req.params.qid, 20);
  const c = D().checkins[qid];
  if (!c) {
    need(/^Q\d+$/.test(qid), 'We don’t have this film yet', 404);
    const w = await within(wdFilm(qid), 7000, null).catch(() => null);
    need(w, 'We don’t have this film yet', 404);
    res.set('Cache-Control', 'public, max-age=300, s-maxage=3600');
    return { qid, ...w, poster: null, star: null, going: 0, watched: 0, fdfs: 0, rating: null, ratings: 0, dist: [0, 0, 0, 0, 0], reviews: [], photos: [], hype: { score: 0, label: 'Quiet' }, fresh: true };
  }
  res.set('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400');
  const fans = Object.entries(c.fans);
  const ratings = fans.map(([, f]) => f.rating).filter(Boolean);
  return {
    qid: req.params.qid, title: c.title, date: c.date, poster: c.poster || null, description: c.description || '',
    star: { id: c.starId, name: c.starName || nameOf(c.starId), image: c.starImage || imageOf(c.starId) },
    going: fans.filter(([, f]) => f.status === 'going').length, watched: fans.filter(([, f]) => f.status === 'watched').length, fdfs: fans.filter(([, f]) => f.fdfs).length,
    rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null, ratings: ratings.length,
    dist: [5, 4, 3, 2, 1].map((n) => ratings.filter((r) => r === n).length),
    reviews: fans.filter(([, f]) => f.rating).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, 30)
      .map(([id, f]) => ({ user: publicUser(D().users[id]), rating: f.rating, review: f.review || '', at: f.at })).filter((r) => r.user),
    photos: fans.filter(([, f]) => f.photo).slice(-12).map(([, f]) => f.photo),
    hype: core.hypeOf(c.starId, fans.map(([, f]) => f)),
  };
}));

fanRouter.get('/club/:starId/boxoffice', route(async (req, res) => {
  const star = await findStar(starKey(req.params.starId));
  need(star, 'Unknown star', 404);
  res.set('Cache-Control', 'public, max-age=3600, s-maxage=21600');
  return { boxOffice: await within(boxOffice(star).catch(() => null), 8000, null) };
}));

/* ---------- leaderboards with faces ---------- */
fanRouter.get('/leaders', route((req, res) => {
  res.set('Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=600');
  const db = D(), st = standings();
  const fans = [...st.byUser].map(([id, u]) => ({ user: publicUser(db.users[id]), points: u.total, level: levelOf(u.total), top: u.clubs[0] ? { starId: u.clubs[0].starId, starName: u.clubs[0].starName } : null }))
    .filter((x) => x.user && x.points > 0).sort((a, b) => b.points - a.points).slice(0, 25);
  const weekly = {};
  Object.values(db.weekly?.[weekKey()] || {}).forEach((c) => Object.entries(c.fans).forEach(([id, p]) => { weekly[id] = (weekly[id] || 0) + p; }));
  const week = Object.entries(weekly).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, p]) => ({ user: publicUser(db.users[id]), points: Math.round(p) })).filter((x) => x.user);
  const wars = warsFor().map(([a, b]) => ({ a: warSide(a), b: warSide(b) })).sort((x, y) => (y.a.score + y.b.score) - (x.a.score + x.b.score)).slice(0, 10);
  const cities = {};
  Object.values(db.cityVotes || {}).forEach((v) => Object.values(v).forEach(({ city }) => { cities[city] = (cities[city] || 0) + 1; }));
  const colleges = {};
  Object.values(db.colleges || {}).forEach((v) => Object.values(v).forEach(({ name }) => { colleges[name] = (colleges[name] || 0) + 1; }));
  const top = (o) => Object.entries(o).map(([name, fans]) => ({ name, fans })).sort((a, b) => b.fans - a.fans).slice(0, 10);
  const squads = Object.values(db.squads || {}).map((s) => ({ ...squadView(s), starName: nameOf(s.starId) })).sort((a, b) => b.points - a.points).slice(0, 10)
    .map((s) => ({ id: s.id, name: s.name, starId: s.starId, starName: s.starName, points: s.points, size: s.size, faces: s.members.slice(0, 4).map((m) => m.user) }));
  return { fans, week, wars, cities: top(cities), colleges: top(colleges), squads, endsAt: weekStart(1).toISOString() };
}));

/* ---------- daily digest: star of the day, on this day, top news ---------- */
const seedPick = (arr, seed) => arr[crypto.createHash('sha1').update(seed).digest().readUInt32LE(0) % arr.length];
fanRouter.get('/digest', route(async (req, res) => {
  const ind = /^[a-z]{3,12}$/.test(req.query.industry || '') ? req.query.industry : 'all';
  const day = todayIST();
  const base = await cached(`digest2:${ind}:${day}`, 3 * 3600_000, async () => {
    const list = await within((ind === 'all' ? allStars('global') : industryStars(ind, 'global')).catch(() => []), 5000, []);
    const pool = list.filter((s) => s.image).slice(0, 60);
    const pick = pool.length ? seedPick(pool, `${day}:${ind}`) : null;
    const md = day.slice(5);
    const newsStars = list.slice(0, 4);
    const [bdays, films, newsLists] = await Promise.all([
      within(birthdays(list.slice(0, 80)).catch(() => ({})), 5000, {}),
      within(Promise.all(list.slice(0, 8).map((s) => starFacts(s).then((f) => ({ s, f })).catch(() => null))), 9000, null),
      within(Promise.all(newsStars.map((s) => news(s.newsQuery, 4, [s.fullName, s.name]).then((n) => n.slice(0, 2).map((x) => ({ ...x, star: { id: s.id, name: s.name, image: s.image } }))).catch(() => []))), 5000, []),
    ]);
    const onThisDay = list.slice(0, 80).filter((s) => bdays[s.id]?.slice(5) === md)
      .map((s) => ({ kind: 'birthday', star: { id: s.id, name: s.name, image: s.image }, text: `${s.name} turns ${Number(day.slice(0, 4)) - Number(bdays[s.id].slice(0, 4))} today` }));
    (films || []).filter(Boolean).forEach(({ s, f }) => f.films.filter((x) => x.date?.slice(5) === md && x.date < day).slice(0, 1)
      .forEach((x) => onThisDay.push({ kind: 'film', star: { id: s.id, name: s.name, image: s.image }, film: { qid: x.qid, title: x.title }, text: `${x.title} released ${Number(day.slice(0, 4)) - Number(x.date.slice(0, 4))} years ago today` })));
    const items = newsLists.flat();
    return {
      starOfDay: pick && { id: pick.id, name: pick.name, image: pick.image, imageOriginal: pick.imageOriginal || pick.image, description: pick.description || '', industry: pick.industry },
      onThisDay: onThisDay.slice(0, 6),
      filmsChecked: !!films,
      news: items.filter((n) => n.image).concat(items.filter((n) => !n.image)).slice(0, 5),
    };
  }, { partial: (r) => !r.starOfDay || !r.news.length || !r.filmsChecked });
  // Signed-in fans: news about the stars they follow comes first.
  let mine = [];
  if (req.uid) {
    const followed = Object.entries(D().starFollows).filter(([, l]) => l.some((f) => (f.id || f) === req.uid)).slice(0, 3);
    mine = (await within(Promise.all(followed.map(async ([id, l]) => {
      const meta = l.find((f) => (f.id || f) === req.uid); const name = meta.starName || nameOf(id);
      return (await news(name, 3, name).catch(() => [])).slice(0, 2).map((x) => ({ ...x, star: { id, name, image: meta.starImage } }));
    })), 5000, [])).flat();
  }
  if (!req.uid) res.set('Cache-Control', 'public, max-age=300, s-maxage=900');
  const seen = new Set();
  const newsList = [...mine, ...base.news].filter((n) => !seen.has(n.url) && seen.add(n.url)).slice(0, 5);
  return { day, ...base, news: newsList, streak: req.uid ? core.wallet(req.uid).streak || 0 : null };
}));

/* ---------- creator program (fan-page admins) & club moderators ---------- */
fanRouter.post('/creator/apply', route((req) => {
  const uid = authed(req), db = D();
  const platform = ['instagram', 'youtube', 'x', 'facebook', 'sharechat', 'moj'].includes(req.body?.platform) ? req.body.platform : null;
  const handle = clean(String(req.body?.handle || '').replace(/^@/, ''), 40);
  const followers = Math.round(Number(req.body?.followers) || 0);
  need(platform, 'Pick a platform');
  need(/^[A-Za-z0-9._-]{2,40}$/.test(handle), 'Enter your page handle');
  need(followers >= 1000, 'Creator program is for fan pages with 1,000+ followers');
  db.creatorApps ||= [];
  need(!db.creatorApps.some((a) => a.uid === uid && a.status === 'pending'), 'Your application is being reviewed');
  db.creatorApps.push({ id: newId(), uid, platform, handle, followers, star: clean(req.body?.star, 80), status: 'pending', at: now() });
  save();
  return { ok: true };
}));
fanRouter.get('/creator/mine', route((req) => {
  const uid = authed(req);
  return { creator: !!D().users[uid].creator, app: (D().creatorApps || []).filter((a) => a.uid === uid).at(-1) || null };
}));
fanRouter.get('/admin/creators', route((req) => {
  need(core.isAdmin(req.uid), 'Admins only', 403);
  return (D().creatorApps || []).slice(-100).reverse().map((a) => ({ ...a, user: publicUser(D().users[a.uid]) }));
}));
fanRouter.post('/admin/creators/:id', route((req) => {
  need(core.isAdmin(req.uid), 'Admins only', 403);
  const a = (D().creatorApps || []).find((x) => x.id === req.params.id);
  need(a, 'Not found', 404);
  a.status = req.body?.approve ? 'approved' : 'declined';
  if (D().users[a.uid]) {
    D().users[a.uid].creator = a.status === 'approved';
    notify(a.uid, 'creator', a.status === 'approved' ? 'You’re now a verified StarLoop Creator! Your badge is live.' : 'Your creator application wasn’t approved this time.', `/fan/${a.uid}`);
  }
  save();
  return { ok: true };
}));
fanRouter.post('/admin/mods', route((req) => {
  need(core.isAdmin(req.uid), 'Admins only', 403);
  const star = starKey(req.body?.starId), uid = clean(req.body?.uid, 20), db = D();
  need(star && db.users[uid], 'Pick a club and a fan');
  const list = ((db.mods ||= {})[star] ||= []);
  if (req.body?.on) { if (!list.includes(uid)) list.push(uid); } else db.mods[star] = list.filter((x) => x !== uid);
  save();
  return { ok: true, mods: db.mods[star] };
}));

/* ---------- for search-engine pages (server/seo.js) ---------- */
export function seoFan(id) {
  const u = D().users[id];
  if (!u) return null;
  const f = pointsOf(id);
  return { name: u.name, handle: u.handle, bio: u.bio, avatar: u.avatar, level: levelOf(f.total), points: f.total, clubs: f.clubs.slice(0, 5) };
}
export function seoClub(star) {
  const board = clubBoard(star).slice(0, 10);
  return { members: D().clubs[star]?.members.length || 0, topFans: board.map((f) => ({ name: f.user.name, points: f.points })),
    posts: D().posts.filter((p) => p.starId === star).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8).map((p) => ({ text: p.text, by: D().users[p.userId]?.name })) };
}
export function seoFilm(qid) { return D().checkins[qid] || null; }
export function seoLists() {
  const db = D();
  return {
    fans: Object.values(db.users).filter((u) => db.posts.some((p) => p.userId === u.id) || Object.values(db.clubs).some((c) => c.members.includes(u.id))).map((u) => u.id),
    films: Object.keys(db.checkins),
  };
}
void newId;
