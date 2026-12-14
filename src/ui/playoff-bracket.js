const sections = [
  ["play-in", "Play-In"],
  ["rounds", "Playoff rounds"],
  ["upper", "Upper Bracket"],
  ["lower", "Lower Bracket"],
  ["finals", "Finals"],
];
const stageNames = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function describeStage(stage) {
  const label = String(stage || "").trim().replace(/\s+/g, " ") || "Playoffs";
  const key = label.toLowerCase().replace(/[’']/g, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ");
  const side = key.match(/^(upper|lower|winners?|losers?)(?: bracket)?\s+(.+)$/);
  const playIn = key.match(/^play ?ins?\b\s*(.*)$/);
  const group = playIn ? "play-in"
    : side ? (/^(upper|winners?)$/.test(side[1]) ? "upper" : "lower")
      : /^(?:grand finals?\b|bracket reset\b|finals?$)/.test(key) ? "finals" : "rounds";
  const name = (side?.[2] ?? playIn?.[1] ?? key).replace(/^playoffs? /, "");
  const round = name.match(/^round\s*(\d+)$/);
  const canonical = /^quarter\s?finals?$/.test(name) ? "Quarterfinals"
    : /^semi\s?finals?$/.test(name) ? "Semifinals"
      : /^finals?$/.test(name) ? "Final"
        : /^grand finals?$/.test(name) ? "Grand Final"
          : round ? `Round ${Number(round[1])}` : "";
  const title = playIn && (!name || name === "stage") ? "Play-In Stage"
    : canonical && side ? `${group === "upper" ? "Upper" : "Lower"} Bracket ${canonical}`
      : canonical && playIn ? `Play-In ${canonical}` : canonical || label;
  const order = round ? Number(round[1])
    : { Quarterfinals: 100, Semifinals: 200, Final: 300, "Grand Final": 400 }[canonical];
  return { group, title, order };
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
      round.matches.sort((a, b) => matchStarts.get(a) - matchStarts.get(b));
    }
    return { id, title, rounds: groupRounds };
  }).filter((section) => section.rounds.length);
}
