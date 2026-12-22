// What this device remembers about the lessons (nothing is sent anywhere):
//   today's lesson  chosen on the home screen, or set by a lesson link with
//                   ?today=1 (the teacher's QR code)
//   できた印        the result of おわりの3問 and of the 練習問題 for each lesson
//   ノート          which blanks of きょうのノート are open, per lesson
import { prefs } from '../core/dom.js';

export function todayNo() {
  const n = parseInt(prefs.get('lesson:today', ''), 10);
  return Number.isFinite(n) ? n : null;
}

export function setToday(no) {
  prefs.set('lesson:today', no ? String(no) : null);
}

function readMap(key) {
  try {
    const d = JSON.parse(prefs.get(key, '{}'));
    return d && typeof d === 'object' ? d : {};
  } catch (e) {
    return {};
  }
}

export function doneMap() {
  return readMap('lesson:done');
}

export function setDone(no, score, total) {
  const d = doneMap();
  d[no] = { score, total };
  prefs.set('lesson:done', JSON.stringify(d));
}

// 練習問題: the last result of each lesson, with the ids of the questions
// that were wrong (so "まちがえた問題だけ" can be done again on another day)
export function practiceMap() {
  return readMap('lesson:practice');
}

export function setPracticeDone(no, score, total, wrong = []) {
  const d = practiceMap();
  d[no] = { score, total, wrong: [...wrong] };
  prefs.set('lesson:practice', JSON.stringify(d));
}

// after a round of the wrong ones: forget those now answered right
// (the score of the full round stays as it was)
export function setPracticeWrong(no, wrong) {
  const d = practiceMap();
  if (!d[no]) return;
  d[no].wrong = [...wrong];
  prefs.set('lesson:practice', JSON.stringify(d));
}

// きょうのノート: the open blanks of a lesson, as "sentence-blank" keys
export function openBlanks(no) {
  const v = readMap('lesson:notes')[no];
  return new Set(Array.isArray(v) ? v : []);
}

export function setOpenBlanks(no, set) {
  const d = readMap('lesson:notes');
  if (set.size) d[no] = [...set];
  else delete d[no];
  prefs.set('lesson:notes', Object.keys(d).length ? JSON.stringify(d) : null);
}

// the hash students open from the teacher's QR code: it also makes the
// lesson today's lesson on their phone
export function lessonShareHash(no) {
  return `#/lesson/${no}?today=1`;
}
