const CM_PER_CSS_PX = 2.54 / 96;
const radians = (degrees) => degrees * Math.PI / 180;
const verbs = /^(am|is|are|was|were|be|been|being|has|have|had|do|does|did|can|could|may|might|must|shall|should|will|would|make|makes|made|limits?|influences?|depends?|tends?|grow[s]?|moves?|change[s]?|interfere[s]?|read[s]?|search(?:es)?)$/i;
const functionWords = /^(a|an|the|this|that|these|those|its|their|our|your|my|some|every|each|no)$/i;
const prep = /^(in|on|at|from|to|with|without|by|of|for|as|into|through|between|under|over|than)$/i;
const connect = /^(and|or|but|yet|because|although|while|when|where|even|which|who)$/i;
// Words a line should never end on: they lean on the next word ("when it / is cold", "such / as glucose").
const leaning = /^(a|an|the|this|that|these|those|its|their|our|your|my|his|her|some|every|each|no|any|both|all|many|much|few|several|such|more|most|less|very|too|so|not|only|about|it|they|he|she|we|you|i|them|him|us|in|on|at|from|to|with|without|by|of|for|as|into|through|between|under|over|than|and|or|but|nor|yet|because|although|while|when|where|whether|if|which|who|whose|whom)$/i;
const auxiliary = /^(am|is|are|was|were|be|been|being|has|have|had|do|does|did|can|could|may|might|must|shall|should|will|would)$/i;
const count = (s) => (s.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) || []).length;
const termOf = (token = '') => token.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
const MAX_WORDS = 8, MAX_CHARS = 48;
const sentenceEnd = /[.!?][”’"')\]]*$/u;
const width = tokens => tokens.join(' ').length;

// How good a break is before tokens[k]: after a comma or before a connective or preposition is good; leaving
// an article, pronoun or preposition at the end of a line is not. Lines near the balanced length score higher.
function breakScore(tokens, k, target) {
  const prev = tokens[k - 1], before = termOf(prev), next = termOf(tokens[k]);
  let score = -0.35 * Math.abs(k - target);
  if (/[,–—][”’"')\]]*$/u.test(prev)) score += 4;
  if (connect.test(next)) score += 3;
  else if (next === 'of') score -= 4;
  else if (prep.test(next)) score += 2;
  else if (verbs.test(next) && !verbs.test(before) && !prep.test(before)) score += 1.5;
  else if (functionWords.test(next) && verbs.test(before)) score += 1;
  if (leaning.test(before)) score -= 10;
  else if (auxiliary.test(before)) score -= 3;
  return score;
}

// One clause (a sentence, or the part before a semicolon or colon) into lines of at most MAX_WORDS words and
// cap characters, never leaving fewer than three words for the last line when it can be helped.
function splitClause(tokens, out, cap) {
  while (tokens.length > MAX_WORDS || (tokens.length > 1 && width(tokens) > cap)) {
    const n = tokens.length, target = n / Math.ceil(Math.max(n / 7, width(tokens) / (cap * 0.875)));
    let best = -1, bestScore = -Infinity;
    for (const floor of [3, 2, 1]) {
      for (let k = floor; k <= Math.min(MAX_WORDS, n - floor); k++) {
        if (width(tokens.slice(0, k)) > cap && k > 1) break;
        const s = breakScore(tokens, k, target);
        if (s > bestScore) { bestScore = s; best = k; }
      }
      if (best > 0) break;
    }
    if (best < 1) best = Math.min(MAX_WORDS, n - 1);
    out.push(tokens.slice(0, best));
    tokens = tokens.slice(best);
  }
  if (tokens.length) out.push(tokens);
}

// A short source line with no closing punctuation, between a finished sentence (or the start) and a line that
// starts with a capital, is a heading: "Ecology 101", "Energy flows". It gets its own line instead of being run
// into the first sentence below it. This matters for PDF text, where headings arrive as plain lines.
function segments(paragraph) {
  const rows = paragraph.split(/\n/u).map(r => r.trim()).filter(Boolean);
  const out = [];
  let run = [];
  rows.forEach((row, i) => {
    const prev = rows[i - 1], next = rows[i + 1];
    const heading = rows.length > 1 && count(row) <= 7 && /^[\p{Lu}\p{N}]/u.test(row) && !/[.,;:!?–—-]$/u.test(row)
      && !/[.!?]\s/u.test(row) && (!prev || /[.!?:]$/u.test(prev) || out.at(-1)?.heading) && (!next || /^[\p{Lu}\p{N}]/u.test(next));
    if (heading) {
      if (run.length) out.push({ text: run.join(' ') });
      run = [];
      out.push({ text: row, heading: true });
    } else run.push(row);
  });
  if (run.length) out.push({ text: run.join(' ') });
  return out;
}

// maxChars is how many characters fit across the reading window at the current type size and letter gap. Lines are
// never longer than that (nor than MAX_CHARS), so a spaced line stays on one row on a phone or at a far distance.
export function phraseLines(input, maxChars = MAX_CHARS) {
  const cap = Math.max(12, Math.min(MAX_CHARS, Math.floor(maxChars) || MAX_CHARS));
  const lines = [];
  const push = tokens => lines.push({ text: tokens.join(' '), words: count(tokens.join(' ')) });
  for (const paragraph of String(input ?? '').split(/\n\s*\n/u)) {
    for (const segment of segments(paragraph)) {
      const tokens = segment.text.match(/\S+/gu) || [];
      const out = [];
      let clause = [];
      const close = () => {
        if (!clause.length) return;
        // A clause of one or two words joins the line before it when that line did not end a sentence and has room.
        const last = out.at(-1);
        if (clause.length <= 2 && last && !sentenceEnd.test(last.at(-1)) && last.length + clause.length <= MAX_WORDS && width([...last, ...clause]) <= cap) last.push(...clause);
        else splitClause(clause, out, cap);
        clause = [];
      };
      for (const token of tokens) {
        clause.push(token);
        if (sentenceEnd.test(token) || (clause.length >= 3 && /[;:][”’"')\]]*$/u.test(token))) close();
      }
      close();
      out.forEach(push);
    }
  }
  return lines;
}

// Characters that fit in a column of the given width: the mean advance of a sample of running text in the reading
// font, plus the letter gap after every character, less a small margin for lines of wider words.
const SAMPLE = 'the membrane is built from a phospholipid bilayer, and its tails avoid water';
let ruler = null;
export function fitChars(columnWidth, font, letterGap) {
  if (!(columnWidth > 0) || typeof document === 'undefined') return MAX_CHARS;
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return MAX_CHARS;
  ruler.font = font;
  const advance = ruler.measureText(SAMPLE).width / SAMPLE.length + (letterGap || 0);
  return advance > 0 ? Math.floor(columnWidth * 0.93 / advance) : MAX_CHARS;
}

export function compute({ text, distance = 55, active = 0, cmPerPixel = CM_PER_CSS_PX, lines = phraseLines(text) }) {
  const cm = Number.isFinite(distance) && distance > 0 ? distance : 55;
  const px = cmPerPixel > 0 ? cmPerPixel : CM_PER_CSS_PX;
  const project = (deg) => cm * Math.tan(radians(deg)) / px;
  const horizontalEccentricity = 0.4;
  const verticalEccentricity = 2;
  const letterGap = project(horizontalEccentricity / 2);
  const rowPitch = project(verticalEccentricity / 2);
  const fontSize = Math.max(16, project(0.58));
  return { lines, active: Math.max(0, Math.min(Math.trunc(active) || 0, lines.length - 1)), distance: cm, letterGap, rowPitch, fontSize, letterArcMin: horizontalEccentricity * 30, rowArcMin: verticalEccentricity * 30, words: lines.reduce((a, l) => a + l.words, 0) };
}
