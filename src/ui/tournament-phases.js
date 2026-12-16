export const formats = {
  round: "Single round robin",
  double: "Double round robin",
  gsl: "GSL / group double elimination",
  "single-elimination": "Single elimination",
  "double-elimination": "Double elimination",
  seeding: "Seeding matches",
  relay: "Relay / King of the Hill",
  "relay-double": "Relay / double elimination",
  custom: "Custom",
};

export const isTable = phase => ["round", "double", "gsl"].includes(phase.format);
export const isRelay = phase => ["relay", "relay-double"].includes(phase?.format);
export const isDouble = phase => ["double-elimination", "relay-double"].includes(phase?.format);
export const isKnockout = phase => phase?.format === "single-elimination" || isDouble(phase) || isRelay(phase);

export function phasesFor(config = {}) {
  if (config.phases?.length) return config.phases;
  const phases = [{ name: "Group Stage", format: "round" }];
  if (config.playoffsEnabled) phases.push({ name: "Playoffs", format: config.bracketFormat || "double-elimination" });
  return phases;
}

export function entryFor(config, participant) {
  return participant.entryPhase || phasesFor(config)[0].name;
}

export function eligibleTeams(config, name) {
  const phases = phasesFor(config);
  const index = phases.findIndex(p => p.name === name);
  return config.participants.filter(team =>
    phases.findIndex(p => p.name === entryFor(config, team)) <= index
  ).map(team => team.team);
}

export function stageOptions(phase, playIn) {
  const { name, format, thirdPlace } = phase;
  if (format === "gsl") return [name, "Opening Match", "Winners Match", "Elimination Match", "Decider Match"];
  if (format === "double") return [name, "Round 1", "Round 2"];
  if (!isKnockout(phase)) return [name];
  const rounds = isDouble(phase)
    ? ["Upper Bracket Round of 16", "Upper Bracket Quarterfinals", "Upper Bracket Semifinals", "Upper Bracket Final",
      "Lower Bracket Round 1", "Lower Bracket Round 2", "Lower Bracket Quarterfinals", "Lower Bracket Semifinals", "Lower Bracket Final"]
    : ["Round 1", "Round of 16", "Quarterfinals", "Semifinals"];
  if (phase.size && phase.size <= 8) {
    const first = phase.size <= 2 ? 4 : phase.size <= 4 ? 3 : 2;
    rounds.splice(0, isDouble(phase) ? first - 1 : first);
  }
  if (playIn) rounds.unshift("Play-In Stage");
  if (thirdPlace) rounds.push("Third Place Match");
  rounds.push("Grand Final");
  return rounds;
}

// Order is presentation metadata, never part of the schedule/match identity.
const orderPrefix = /^\[order:([1-9]\d*)\] /;
export function stageKey(label) {
  return label.replace(orderPrefix, "");
}

export function storedStage(match) {
  const standard = match.phase === (match.knockout ? "Playoffs" : "Group Stage");
  const label = standard ? match.stage : `[phase:${match.phase}] ${match.stage}`;
  return match.knockout && match.bracketOrder ? `[order:${match.bracketOrder}] ${label}` : label;
}

export function readStage(label, playoff) {
  const order = label.match(orderPrefix);
  const name = stageKey(label);
  const parts = name.match(/^\[phase:([^\]]+)\] (.+)$/);
  return {
    phase: parts?.[1] ?? (playoff || order ? "Playoffs" : "Group Stage"),
    stage: parts?.[2] ?? name,
    ...(order && { bracketOrder: Number(order[1]) }),
  };
}

export function phaseError(phases, config, matches) {
  const names = phases.map(p => p.name);
  if (!names.length) return "Add at least one phase.";
  if (names.some(name => !name || name.includes("]") || name === "__custom__")) return "Enter a valid phase name without ].";
  if (new Set(names.map(name => name.toLowerCase())).size !== names.length) return "Phase names must be unique.";
  const entries = new Map(config.participants.map(team => [team.team, entryFor(config, team)]));
  for (const phase of entries.values()) {
    if (!names.includes(phase)) return `Change the participants entering ${phase} before removing it.`;
  }
  for (const team of config.participants) {
    for (const [name, group] of Object.entries(team.groups || {})) {
      const index = names.indexOf(name);
      if (group && (index < names.indexOf(entries.get(team.team)) || !isTable(phases[index]))) {
        return `Clear ${team.team}'s group in ${name} before changing that phase.`;
      }
    }
  }
  for (const match of matches) {
    const position = names.indexOf(match.phase);
    if (position < 0) return `${match.phase} still has matches. Move them first.`;
    if (isRelay(phases[position]) !== isRelay(phasesFor(config).find(p => p.name === match.phase))) {
      return `Move existing matches before switching ${match.phase} between teams and regions.`;
    }
    const clubs = isRelay(phases[position]) ? match.games.flatMap(g => [g.clubA, g.clubB]) : [match.teamA, match.teamB];
    if (clubs.some(team => names.indexOf(entries.get(team)) > position)) {
      return `A team would enter after its match in ${match.phase}.`;
    }
  }
  return "";
}
