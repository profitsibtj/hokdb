const teamName = name => name.trim().toLowerCase();

export function suggestAbbreviation(settings, name, selected = "") {
  const key = teamName(name);
  if (!key) return "";
  if (selected !== "separate") {
    let previous = "";
    for (const config of Object.values(settings).reverse()) {
      const match = config.participants.find(p => teamName(p.team) === key && p.abbreviation);
      if (!match) continue;
      if (selected && match.history?.id === selected) return match.abbreviation;
      if (!match.history?.separate && !previous) previous = match.abbreviation;
    }
    if (previous) return previous;
  }
  const words = name.match(/[\p{L}\p{N}]+/gu) || [];
  const short = words.length === 1 ? words[0].slice(0, 4) : words.map(word => word[0]).join("");
  return short.toUpperCase().slice(0, 10);
}

// Only the primary name can attract automatic links. A one-season alias may
// also be the name of a different organization in another tournament.
export function buildTeamHistory(settings) {
  const groups = new Map();
  const byLeague = new Map();
  const primaryIds = new Map();
  for (const { participants } of Object.values(settings)) {
    for (const { team, history } of participants) {
      if (history?.primary && !history.separate) primaryIds.set(teamName(team), history.id);
    }
  }
  for (const [league, config] of Object.entries(settings)) {
    const teams = new Map();
    byLeague.set(league, teams);
    for (const participant of config.participants) {
      const { team, history } = participant;
      const name = teamName(team);
      const id = history?.id || primaryIds.get(name) || `auto:${name}`;
      const group = groups.get(id) || { id, members: [] };
      const member = { league, team, participant };
      group.members.push(member);
      if (!group.primary || history?.primary) group.primary = member;
      groups.set(id, group);
      teams.set(team, group);
    }
  }
  const names = new Map();
  for (const { primary } of groups.values()) {
    const key = teamName(primary.team);
    names.set(key, (names.get(key) || 0) + 1);
  }
  for (const group of groups.values()) {
    const { team, league } = group.primary;
    group.label = names.get(teamName(team)) > 1 ? `${team} · ${league}` : team;
    group.aliases = group.members.filter(m => teamName(m.team) !== teamName(team))
      .map(m => `${m.team} (${m.league})`).join(", ");
  }
  return { groups, find: (league, team) => byLeague.get(league)?.get(team) };
}

export function linkParticipant(settings, league, participant, selected, name = participant.team) {
  if (selected === "separate") {
    if (!participant.history?.separate) {
      participant.history = { id: crypto.randomUUID(), primary: true, separate: true };
    }
    return;
  }
  if (!selected) {
    delete participant.history;
    const conflict = [...buildTeamHistory(settings).groups.values()].some(group =>
      !group.primary.participant.history?.separate && teamName(group.primary.team) === teamName(name)
      && group.members.some(m => m.league === league && m.participant !== participant));
    if (conflict) throw new Error("This history is already used in this tournament. Choose Separate team.");
    return;
  }
  const group = buildTeamHistory(settings).groups.get(selected);
  if (!group) throw new Error("Linked team changed. Reopen Tournaments.");
  if (group.members.some(m => m.league === league && m.participant !== participant)) {
    throw new Error("This team history is already used in this tournament.");
  }
  if (participant.history?.id === selected) return;
  const primary = group.primary.participant;
  const id = primary.history?.id || crypto.randomUUID();
  primary.history = { ...primary.history, id, primary: true };
  participant.history = { id };
}
