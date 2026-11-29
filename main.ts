// Nine seconds before the deadline — make.fun program/v1 entrypoint (Node 22,
// standard library only, no network, no clock, no randomness).
//
// The entry is the X post itself: a 10-second video about the final seconds
// before a make.fun contest closes, rendered from storyboard.json with ffmpeg
// and posted natively on X with make.fun / @makefunai and the entrant's play
// code in its text.
//
// This program's job is to deterministically regenerate the video's core
// artifact — one SVG frame per second of the video, from the repository's own
// storyboard.json — and to hand the house the post's address: it copies
// POST.json from the repository root into the output directory when the post
// exists, and otherwise writes POST-PENDING.txt saying the post URL goes into
// POST.json before submission. Two runs write identical bytes.
//
// Run it the way the grader does:
//   mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// The grader mounts the repository at /bot and wants output at /output.
// Locally, MAKEFUN_BOT_DIR / MAKEFUN_OUTPUT_DIR stand in for those two.
const BOT_DIR = process.env.MAKEFUN_BOT_DIR ?? "/bot";
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const WIDTH = 1280;
const HEIGHT = 720;
const CARD_START_S = 7.5;

type Beat = {
  t0: number;
  t1: number;
  countdown: string;
  locked: boolean;
  entries_in: number;
};

type Storyboard = {
  title: string;
  competition: string;
  duration_s: number;
  width: number;
  height: number;
  fps: number;
  stake: { prize: string; paid: string; first: string; closes: string };
  entries_in: number;
  beats: Beat[];
  end_card: { referral_code: string; overlay_start_s: number; source: string };
};

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readStoryboard(): Storyboard {
  const raw = readFileSync(join(BOT_DIR, "storyboard.json"), "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("storyboard.json must be a JSON object");
  }
  const sb = parsed as Storyboard;
  if (!Array.isArray(sb.beats) || sb.beats.length === 0) {
    throw new Error("storyboard.json must carry a non-empty beats array");
  }
  if (typeof sb.duration_s !== "number" || sb.duration_s <= 0) {
    throw new Error("storyboard.json must carry a positive duration_s");
  }
  if (sb.width !== WIDTH || sb.height !== HEIGHT) {
    throw new Error(`storyboard.json must be ${WIDTH}x${HEIGHT}`);
  }
  if (typeof sb.end_card?.referral_code !== "string" || sb.end_card.referral_code.length === 0) {
    throw new Error("storyboard.json end_card must carry a referral code");
  }
  // The beats must cover the whole story (0 .. 7.5s) without gaps: a
  // missing slice would render an empty frame.
  let cover = 0;
  for (const b of sb.beats as Beat[]) {
    if (typeof b.t0 !== "number" || typeof b.t1 !== "number" || b.t1 <= b.t0) {
      throw new Error("storyboard.json beats need t0 < t1 numbers");
    }
    // Every field the renderer prints must be present: a beat without
    // them would render "Entries in: undefined" or a blank countdown.
    if (typeof b.countdown !== "string" || b.countdown.length === 0) {
      throw new Error(`storyboard.json beat at ${b.t0}s needs a non-empty countdown string`);
    }
    if (typeof b.locked !== "boolean") {
      throw new Error(`storyboard.json beat at ${b.t0}s needs a boolean locked`);
    }
    if (typeof b.entries_in !== "number" || b.entries_in < 0) {
      throw new Error(`storyboard.json beat at ${b.t0}s needs a non-negative entries_in number`);
    }
    if (b.t0 > cover) {
      throw new Error(`storyboard.json beats gap before ${b.t0}s`);
    }
    cover = Math.max(cover, b.t1);
  }
  if (cover < CARD_START_S) {
    throw new Error(`storyboard.json beats end at ${cover}s, story runs to ${CARD_START_S}s`);
  }
  return sb;
}

// One SVG frame per second of the video, from the storyboard's own data.
// Story seconds show the beat active at that second; card seconds show the
// referral end card (code typed in).
function renderFrame(sb: Storyboard, second: number): string {
  const lines: string[] = [];
  lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`);
  if (second < CARD_START_S) {
    const beat = sb.beats.find((b) => second >= b.t0 && second < b.t1) ?? sb.beats[sb.beats.length - 1];
    lines.push(`<rect width="${WIDTH}" height="${HEIGHT}" fill="#191419"/>`);
    lines.push(`<rect width="${WIDTH}" height="8" fill="#c41c83"/>`);
    lines.push(`<text x="48" y="80" font-family="sans-serif" font-size="40" font-weight="bold" fill="#ffffff">make.fun</text>`);
    lines.push(`<circle cx="282" cy="68" r="9" fill="#c41c83"/>`);
    lines.push(`<rect x="932" y="36" width="300" height="56" rx="28" fill="#c41c83"/>`);
    lines.push(`<text x="1082" y="73" font-family="sans-serif" font-size="24" font-weight="bold" fill="#ffffff" text-anchor="middle">$100 ON THE LINE</text>`);
    lines.push(`<text x="48" y="380" font-family="sans-serif" font-size="230" font-weight="bold" fill="#ffffff">${xmlEscape(beat.countdown)}</text>`);
    const label = beat.locked ? "LOCKED" : "SECONDS LEFT";
    const labelFill = beat.locked ? "#c41c83" : "#ffffff";
    lines.push(`<text x="48" y="500" font-family="sans-serif" font-size="30" font-weight="bold" fill="${labelFill}">${label}</text>`);
    lines.push(`<text x="48" y="540" font-family="sans-serif" font-size="22" fill="#a096a0">entries landing, scoreboard settling</text>`);
    lines.push(`<text x="48" y="628" font-family="sans-serif" font-size="30" font-weight="bold" fill="#ffffff">Entries in: ${beat.entries_in}</text>`);
    // Leaderboard panel.
    lines.push(`<rect x="760" y="150" width="472" height="320" rx="18" fill="#2a2029" stroke="#c41c83" stroke-width="3"/>`);
    lines.push(`<text x="788" y="202" font-family="sans-serif" font-size="30" font-weight="bold" fill="#ffffff">LEADERBOARD</text>`);
    const fracs = [1.0, 0.82, 0.64];
    fracs.forEach((f, i) => {
      const ry = 242 + i * 72;
      lines.push(`<text x="788" y="${ry + 18}" font-family="sans-serif" font-size="30" font-weight="bold" fill="#ffffff">#${i + 1}</text>`);
      lines.push(`<rect x="856" y="${ry}" width="${Math.round(300 * f)}" height="24" rx="8" fill="#c41c83"/>`);
      lines.push(`<text x="1180" y="${ry + 18}" font-family="sans-serif" font-size="30" fill="#a096a0">—</text>`);
    });
    if (beat.locked) {
      lines.push(`<text x="996" y="446" font-family="sans-serif" font-size="30" font-weight="bold" fill="#c41c83" text-anchor="middle">LOCKED</text>`);
    }
    lines.push(`<text x="48" y="700" font-family="sans-serif" font-size="22" fill="#a096a0">Top 50 share $100  •  Score = views + 10x likes, reposts, quotes, replies</text>`);
  } else {
    lines.push(`<rect width="${WIDTH}" height="${HEIGHT}" fill="#c41c83"/>`);
    lines.push(`<text x="640" y="330" font-family="sans-serif" font-size="110" font-weight="bold" fill="#ffffff" text-anchor="middle">make.fun</text>`);
    lines.push(`<text x="230" y="400" font-family="sans-serif" font-size="34" fill="#ffffff">Use my referral code</text>`);
    lines.push(`<rect x="230" y="418" width="777" height="112" rx="36" fill="#ffffff" stroke="#191419" stroke-width="5"/>`);
    lines.push(`<text x="590" y="492" font-family="monospace" font-size="64" font-weight="bold" fill="#191419" text-anchor="middle">${xmlEscape(sb.end_card.referral_code)}</text>`);
  }
  lines.push("</svg>");
  return lines.join("\n") + "\n";
}

const storyboard = readStoryboard();

const outFrames = join(OUTPUT_DIR, "frames");
mkdirSync(outFrames, { recursive: true });

// Deterministic action log: fixed sequence, fixed words, no timestamps,
// no wall clock, no randomness — two runs produce identical bytes.
const actions: { seq: number; action: string; detail: string }[] = [];
let seq = 0;
actions.push({ seq: ++seq, action: "read", detail: "storyboard.json" });

const frameCount = Math.floor(storyboard.duration_s);
for (let second = 0; second < frameCount; second += 1) {
  const svg = renderFrame(storyboard, second);
  const name = `frame-${String(second).padStart(2, "0")}.svg`;
  const path = join(outFrames, name);
  writeFileSync(path, svg, "utf8");
  // Read back every frame, the same way the POST.json copy is checked
  // below: a partial write must fail the run, not ship a broken frame.
  if (readFileSync(path, "utf8") !== svg) {
    throw new Error(`frame ${name} written to ${outFrames} does not match the rendered SVG`);
  }
  actions.push({ seq: ++seq, action: "write", detail: `frames/${name}` });
}

const normalized = JSON.stringify(storyboard, null, 2) + "\n";
writeFileSync(join(OUTPUT_DIR, "storyboard.json"), normalized, "utf8");
actions.push({ seq: ++seq, action: "write", detail: "storyboard.json" });

// The post's address: copy POST.json when the post exists, else say so.
const postSource = join(BOT_DIR, "POST.json");
if (existsSync(postSource)) {
  const raw = readFileSync(postSource, "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("POST.json must be a JSON object, got " + typeof parsed);
  }
  const post = parsed as { url?: unknown };
  if (typeof post.url !== "string" || post.url.length === 0) {
    throw new Error("POST.json must carry a non-empty string field 'url'");
  }
  copyFileSync(postSource, join(OUTPUT_DIR, "POST.json"));
  const copied = readFileSync(join(OUTPUT_DIR, "POST.json"), "utf8");
  if (copied !== raw) {
    throw new Error("POST.json copy to output does not match the source");
  }
  actions.push({ seq: ++seq, action: "copy", detail: "POST.json" });
} else {
  const pending =
    "The X post has not been made yet. Post the video on X, then write its " +
    'address into POST.json as {"url": "https://x.com/<handle>/status/<id>"} ' +
    "and submit again before 2026-12-01T06:00:00.000Z.\n";
  writeFileSync(join(OUTPUT_DIR, "POST-PENDING.txt"), pending, "utf8");
  actions.push({ seq: ++seq, action: "write", detail: "POST-PENDING.txt" });
}

const summary = [
  `title: ${storyboard.title}`,
  `competition: ${storyboard.competition}`,
  `duration_s: ${storyboard.duration_s}`,
  `frames: ${frameCount}`,
  `entries_in: ${storyboard.entries_in} (fetched from make.fun, 2026-11-29)`,
  `end_card: make.fun referral card, code ${storyboard.end_card.referral_code}`,
].join("\n") + "\n";
writeFileSync(join(OUTPUT_DIR, "summary.txt"), summary, "utf8");
actions.push({ seq: ++seq, action: "write", detail: "summary.txt" });

writeFileSync(join(OUTPUT_DIR, "action-log.json"), JSON.stringify(actions, null, 2) + "\n", "utf8");
console.log(`wrote ${frameCount} frames + storyboard.json + summary.txt + action-log.json to ${OUTPUT_DIR}`);
