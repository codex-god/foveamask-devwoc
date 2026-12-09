const CM_PER_CSS_PX = 2.54 / 96;
const radians = (degrees) => degrees * Math.PI / 180;
const verbs = /^(am|is|are|was|were|be|been|being|has|have|had|do|does|did|can|could|may|might|must|shall|should|will|would|make|makes|made|limits?|influences?|depends?|tends?|grow[s]?|moves?|change[s]?|interfere[s]?|read[s]?|search(?:es)?)$/i;
const functionWords = /^(a|an|the|this|that|these|those|its|their|our|your|my|some|every|each|no)$/i;
const prep = /^(in|on|at|from|to|with|without|by|of|for|as|into|through|between|under|over|than)$/i;
const connect = /^(and|or|but|yet|because|although|while|when|where|even|which|who)$/i;
const count = (s) => (s.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) || []).length;

export function phraseLines(input) {
  const lines = [];
  for (const paragraph of String(input ?? '').split(/\n\s*\n/u)) {
    const tokens = paragraph.match(/\S+/gu) || [];
    let line = [];
    const flush = () => { if (line.length) lines.push({ text: line.join(' '), words: count(line.join(' ')) }); line = []; };
    tokens.forEach((token, i) => {
      const term = token.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
      const prior = (tokens[i - 1] || '').toLowerCase();
      const boundary = connect.test(term) || prep.test(term) || (verbs.test(term) && !verbs.test(prior) && !prep.test(prior)) || (functionWords.test(term) && verbs.test(prior));
      if (line.length >= 5 && boundary) flush();
      line.push(token);
      if (/[.!?;:][”’"')\]]*$/u.test(token) || (line.length >= 5 && /,[”’"')\]]*$/u.test(token))) flush();
    });
    flush();
  }
  return lines;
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
