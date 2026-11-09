#!/usr/bin/env node
'use strict';

/**
 * 验收一个带 alpha 的循环 WebM。
 *
 *   node scripts/check-loop.js <file.webm> [--width 580] [--height 952]
 *                              [--fps 30] [--max-mb 3] [--min-sec 5] [--max-sec 12]
 *
 * 几个容易踩的坑，这个脚本都会替你看：
 *
 *   - ffprobe 对 WebM 的 alpha 是瞎的，永远只报 yuv420p。
 *     真正的判据是用 libvpx 解码器解 alphaextract：能解出来就有，报
 *     "Requested planes not available" 就是没有。
 *   - H.264 的 mp4 无论怎么导都不会有 alpha。
 *   - alpha 全 0 或全 255 都等于白做。
 *   - 首尾帧对不上，循环就会跳一下。
 */

const { execFileSync } = require('child_process');
const fs = require('fs');

const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const FFPROBE = process.env.FFPROBE || 'ffprobe';

const argv = process.argv.slice(2);
const file = argv.find((a) => !a.startsWith('--'));
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

if (!file) {
  console.error('用法: node scripts/check-loop.js <file.webm> [--width N] [--height N] [--fps N] [--max-mb N]');
  process.exit(2);
}

const WANT = {
  width: opt('width', null),
  height: opt('height', null),
  fps: Number(opt('fps', 30)),
  maxMb: Number(opt('max-mb', 3)),
  minSec: Number(opt('min-sec', 5)),
  maxSec: Number(opt('max-sec', 12)),
};

let pass = 0;
let fail = 0;
const ok = (m) => { pass++; console.log(`  ✓ ${m}`); };
const bad = (m) => { fail++; console.log(`  ✗ ${m}`); };
const warn = (m) => console.log(`  ! ${m}`);

function probe(target) {
  const out = execFileSync(
    FFPROBE,
    [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate,nb_frames:format=duration',
      '-of', 'json', target,
    ],
    { encoding: 'utf8' }
  );
  return JSON.parse(out);
}

// VP9 的 alpha 只有 libvpx 解码器会还原，ffmpeg 自带的 vp9 解码器不认
function decoderArgs(codec) {
  return /^vp0?9$/.test(codec) ? ['-c:v', 'libvpx-vp9'] : [];
}

function readAlpha(target, w, h, codec) {
  try {
    const buf = execFileSync(
      FFMPEG,
      [...decoderArgs(codec), '-v', 'error', '-i', target,
        '-vf', 'alphaextract', '-frames:v', '1',
        '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
      { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }
    );
    return buf.length === w * h ? buf : null;
  } catch {
    return null;
  }
}

function readRgba(target, index, w, h, codec) {
  try {
    const buf = execFileSync(
      FFMPEG,
      [...decoderArgs(codec), '-v', 'error', '-i', target,
        '-vf', `select=eq(n\\,${index}),format=rgba`,
        '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
      { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }
    );
    return buf.length >= w * h * 4 ? buf : null;
  } catch {
    return null;
  }
}

console.log(`\n检查 ${file}\n`);

if (!fs.existsSync(file)) {
  bad(`文件不存在: ${file}`);
  process.exit(1);
}
const mb = fs.statSync(file).size / 1024 / 1024;
ok(`文件存在（${mb.toFixed(2)} MB）`);

let info;
try {
  info = probe(file);
} catch (err) {
  bad(`ffprobe 读不了这个文件：${err.message.split('\n')[0]}`);
  process.exit(1);
}
const s = info.streams && info.streams[0];
if (!s) {
  bad('文件里没有视频流');
  process.exit(1);
}

// 编码
const codec = s.codec_name || '';
if (/^(vp9|vp09|av01|av1)$/.test(codec)) {
  ok(`编码 ${codec}`);
} else if (/^(h264|hevc|mpeg4)$/.test(codec)) {
  bad(`编码 ${codec} 不支持 alpha，Chromium 会丢掉透明通道`);
} else {
  warn(`编码 ${codec}，未验证`);
}

const w = Number(s.width);
const h = Number(s.height);

// alpha —— 唯一可靠的判据
const alpha = readAlpha(file, w, h, codec);
if (alpha) {
  ok(`alpha 通道有效（ffprobe 只会报 ${s.pix_fmt}，这个不用管）`);
} else {
  bad('解不出 alpha 通道 —— 叠在背景上会是黑底方块');
}

// 尺寸
if (WANT.width && WANT.height) {
  if (w === Number(WANT.width) && h === Number(WANT.height)) ok(`尺寸 ${w}×${h}`);
  else bad(`尺寸 ${w}×${h}，期望 ${WANT.width}×${WANT.height}`);
} else {
  ok(`尺寸 ${w}×${h}`);
}

// 帧率
let fps = 0;
if (s.r_frame_rate && s.r_frame_rate.includes('/')) {
  const [a, b] = s.r_frame_rate.split('/').map(Number);
  fps = b ? a / b : 0;
}
if (Math.abs(fps - WANT.fps) < 0.5) ok(`帧率 ${fps.toFixed(2)} fps`);
else bad(`帧率 ${fps.toFixed(2)} fps，期望 ${WANT.fps}`);

// 时长
const duration = Number((info.format && info.format.duration) || s.duration || 0);
if (duration >= WANT.minSec && duration <= WANT.maxSec) ok(`时长 ${duration.toFixed(2)} s`);
else bad(`时长 ${duration.toFixed(2)} s，期望 ${WANT.minSec}–${WANT.maxSec} s`);

// 体积
if (mb <= WANT.maxMb) ok(`体积 ${mb.toFixed(2)} MB ≤ ${WANT.maxMb} MB`);
else warn(`体积 ${mb.toFixed(2)} MB 超过 ${WANT.maxMb} MB，可提高 crf 或缩画布`);

// alpha 覆盖率
if (alpha) {
  let transparent = 0;
  let semi = 0;
  for (const v of alpha) {
    if (v <= 8) transparent++;
    else if (v < 247) semi++;
  }
  const ratio = transparent / alpha.length;
  const visible = 1 - ratio;
  if (ratio > 0.99) {
    bad('alpha 全 0，画面整个是透明的');
  } else if (ratio < 0.01) {
    bad('alpha 全 255，等于不透明 —— 检查导出时有没有真的带 alpha');
  } else {
    ok(`角色占画面 ${(visible * 100).toFixed(1)}%，透明 ${(ratio * 100).toFixed(1)}%，羽化边缘 ${(semi / alpha.length * 100).toFixed(1)}%`);
  }
}

// 循环接缝
const total = s.nb_frames && s.nb_frames !== 'N/A'
  ? Number(s.nb_frames)
  : Math.max(1, Math.round(duration * fps));

const f0 = readRgba(file, 0, w, h, codec);
const fN = readRgba(file, total - 1, w, h, codec);

if (!f0 || !fN) {
  warn('读不出首尾帧，跳过循环检查');
} else {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    const a1 = f0[i * 4 + 3];
    const a2 = fN[i * 4 + 3];
    if (a1 <= 8 && a2 <= 8) continue; // 两帧都透明，看不见的差异不算
    for (let c = 0; c < 3; c++) {
      const d = f0[i * 4 + c] - fN[i * 4 + c];
      sum += d * d;
      n++;
    }
    const da = a1 - a2;
    sum += da * da;
    n++;
  }
  const mse = n ? sum / n : 0;
  const psnr = mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse);
  if (psnr >= 30) ok(`首尾帧 PSNR ${psnr.toFixed(1)} dB（循环接缝小）`);
  else if (psnr >= 24) warn(`首尾帧 PSNR ${psnr.toFixed(1)} dB，接缝可能看得出来`);
  else bad(`首尾帧 PSNR ${psnr.toFixed(1)} dB，循环会明显跳一下`);
}

console.log(`\n${pass} 通过, ${fail} 失败\n`);
process.exit(fail ? 1 : 0);
