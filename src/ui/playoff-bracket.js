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
  const canonical = /^quarter\s?finals?$/.test(name) ? "Quarterfinals"
    : /^semi\s?finals?$/.test(name) ? "Semifinals"
      : /^finals?$/.test(name) ? "Final"
        : /^grand finals?$/.test(name) ? "Grand Final"
          : round ? `Round ${Number(round[1])}` : "";
  const title = playIn && (!name || name === "stage") ? "Play-In Stage"
    : canonical || roundLabel || (playIn ? label.replace(/^play[\s-]?ins?[\s:–—-]+/i, "") : label);
  const order = /^(?:3rd|third) place\b/.test(key) ? 500 : round ? Number(round[1])
    : { Quarterfinals: 100, Semifinals: 200, Final: 300, "Grand Final": 400 }[canonical];
  return { group, title, order, explicitSide: Boolean(side), hasRound: !side || Boolean(roundLabel) };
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
