const sections = [
  ["play-in", "Play-In"],
  ["upper", "Upper Bracket"],
  ["lower", "Lower Bracket"],
  ["finals", "Finals"],
];
const stageNames = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const bracketSide = "(upper|lower|ub|lb|winners?|losers?)";
const leadingBracket = new RegExp(`^${bracketSide}\\b[’']?(?:[\\s_-]+bracket\\b)?(?:[\\s_:–—-]+(.*))?$`, "i");
const trailingBracket = new RegExp(`^(.+?)(?:\\s+|\\s*[(–—:-]\\s*)${bracketSide}[’']?(?:[\\s_-]+bracket\\b)?\\)?$`, "i");

function describeStage(stage) {
  const label = String(stage || "").trim().replace(/\s+/g, " ") || "Playoffs";
  const key = label.toLowerCase().replace(/[’']/g, "").replace(/[-_()]+/g, " ").replace(/\s+/g, " ").trim();
  const leadingSide = label.match(leadingBracket);
  const trailingSide = label.match(trailingBracket);
  const side = leadingSide?.[1] ?? trailingSide?.[2];
  const playIn = key.match(/^play ?ins?\b\s*(.*)$/);
  const group = playIn ? "play-in"
    : /^(?:lower|lb|losers?)$/i.test(side) ? "lower"
      : /^(?:grand finals?\b|bracket reset\b|(?:3rd|third) place\b)/.test(key) ? "finals" : "upper";
  const roundLabel = (leadingSide?.[2] ?? trailingSide?.[1] ?? "").trim();
  const name = (playIn?.[1] ?? (roundLabel || key)).toLowerCase().replace(/[-_]+/g, " ").replace(/^playoffs? /, "");
  const round = name.match(/^round\s*(\d+)$/);
  const fieldSize = name.match(/^round of (\d+)$/);
  const canonical = /^quarter\s?finals?$/.test(name) ? "Quarterfinals"
    : /^semi\s?finals?$/.test(name) ? "Semifinals"
      : /^finals?$/.test(name) ? "Final"
        : /^grand finals?$/.test(name) ? "Grand Final"
          : round ? `Round ${Number(round[1])}` : "";
  const title = playIn && (!name || name === "stage") ? "Play-In Stage"
    : canonical || roundLabel || (playIn ? label.replace(/^play[\s-]?ins?[\s:–—-]+/i, "") : label);
  const thirdPlace = /^(?:3rd|third) place\b/.test(key);
  const order = thirdPlace ? 500 : /^bracket reset\b/.test(key) ? 450
    : fieldSize ? 100 - Math.log2(Number(fieldSize[1]) || 2)
    : round ? Number(round[1])
    : { Quarterfinals: 100, Semifinals: 200, Final: 300, "Grand Final": 400 }[canonical];
  return { group, title, order, thirdPlace, explicitSide: Boolean(side), hasRound: !side || Boolean(roundLabel) };
}

export function hasBracketSide(stage) {
  return describeStage(stage).explicitSide;
}

export function formatPlayoffStage(stage, doubleElimination = true) {
  const { group, title, hasRound } = describeStage(stage);
  if (group === "play-in") return title === "Play-In Stage" ? "Play-In" : `Play-In ${title}`;
  if (group === "finals") return title;
  if (!doubleElimination) return stage;
  const bracket = group === "lower" ? "LB" : "UB";
  return hasRound ? `${bracket} ${title}` : bracket;
}

function orderRound(matches, starts) {
  const byTime = [...matches].sort((a, b) => starts.get(a) - starts.get(b));
  const slots = new Map();
  const automatic = [];
  for (const match of byTime) {
    const slot = match.bracketOrder;
    if (slot && !slots.has(slot)) slots.set(slot, match);
    else automatic.push(match);
  }
  // Fill unused positions by start time, even when the round is incomplete.
  let next = 1;
  for (const match of automatic) {
    while (slots.has(next)) next++;
    slots.set(next++, match);
  }
  return [...slots].sort(([a], [b]) => a - b).map(([, match]) => match);
}

export function buildPlayoffBracket(matches, getMatchStart) {
  const rounds = new Map();
  const matchStarts = new Map();
  for (const match of matches) {
    const stage = describeStage(match.stage);
    const key = `${stage.group}:${stage.title.toLowerCase()}`;
    const matchStart = getMatchStart(match);
    const start = Number.isFinite(matchStart) ? matchStart : Infinity;
    matchStarts.set(match, start);
    if (!rounds.has(key)) rounds.set(key, { ...stage, start, matches: [] });
    const entry = rounds.get(key);
    entry.start = Math.min(entry.start, start);
    entry.matches.push(match);
  }

  return sections.map(([id, title]) => {
    const groupRounds = [...rounds.values()].filter((round) => round.group === id);
    const useRoundOrder = groupRounds.every((round) => round.order !== undefined);
    groupRounds.sort((a, b) => (useRoundOrder ? a.order - b.order : 0)
      || a.start - b.start || stageNames.compare(a.title, b.title));
    for (const round of groupRounds) {
      round.matches = orderRound(round.matches, matchStarts);
    }
    return { id, title, rounds: groupRounds };
  }).filter((section) => section.rounds.length);
}

// Only link adjacent rounds when the advancing team can be identified uniquely.
function connectRounds(from, to, paths) {
  if (!from || !to) return;
  for (const source of from) {
    const targets = to.filter(target => source.teams.some(team => target.teams.includes(team)));
    if (targets.length !== 1) continue;
    const target = targets[0];
    const x = source.right;
    if (target.left <= x) continue;
    paths.push(`M${x} ${source.y} H${(x + target.left) / 2} V${target.y} H${target.left}`);
  }
}

export function drawBracket(layout) {
  const bounds = layout.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const svg = layout.querySelector(".bracket-lines");
  const paths = [];
  function cards(round) {
    return [...round.querySelectorAll(".bracket-match")].map(card => {
      const rect = card.getBoundingClientRect();
      const winner = card.querySelector(".bracket-winner span");
      const teams = [...card.querySelectorAll(".bracket-team span")]
        .map(span => span.textContent.trim()).filter(name => name && !/^(TBD|TBA|Winner of .*|Loser of .*)$/i.test(name));
      return { left: rect.left - bounds.left, right: rect.right - bounds.left,
        y: rect.top - bounds.top + rect.height / 2, teams, winner: winner?.textContent.trim() };
    });
  }
  const tracks = [".bracket-track", ".bracket-section-lower"].map(selector =>
    [...layout.querySelectorAll(selector + " .bracket-round")].map(cards)
  ).filter(track => track.length);
  const finals = layout.querySelector(".bracket-section-finals");
  let finalCards;
  if (finals && tracks.length) {
    const first = finals.querySelector(".bracket-round");
    const scale = bounds.height / layout.offsetHeight;
    const ends = tracks.flatMap(track => track.at(-1).map(card => card.y));
    const center = (Math.min(...ends) + Math.max(...ends)) / 2;
    const finalBounds = finals.getBoundingClientRect();
    const positions = cards(first).map(card => card.y);
    const offset = center - (positions[0] + positions.at(-1)) / 2 + finalBounds.top - bounds.top;
    const top = Math.max(0, Math.min(offset, bounds.height - finalBounds.height));
    finals.style.setProperty("--final-offset", `${top / scale}px`);
    if (!first.classList.contains("bracket-third")) finalCards = cards(first);
  }
  for (const track of tracks) {
    track.forEach((round, index) => {
      const sources = round.map(card => card.winner ? { ...card, teams: [card.winner] } : card);
      connectRounds(sources, track[index + 1] || finalCards, paths);
    });
  }
  svg.setAttribute("viewBox", `0 0 ${bounds.width} ${bounds.height}`);
  svg.innerHTML = paths.length ? `<path d="${paths.join(" ")}"/>` : "";
}
