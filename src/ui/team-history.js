// A participant belongs to one tournament. Only an explicit link shares a history.
export function buildTeamHistory(settings) {
  const groups = new Map();
  const byLeague = new Map();
  for (const [league, config] of Object.entries(settings)) {
    const teams = new Map();
    byLeague.set(league, teams);
    for (const participant of config.participants) {
      const { team, history } = participant;
      const id = history?.id || JSON.stringify([league, team]);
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
    names.set(primary.team, (names.get(primary.team) || 0) + 1);
  }
  for (const group of groups.values()) {
    const { team, league } = group.primary;
    group.label = names.get(team) > 1 ? `${team} · ${league}` : team;
    group.aliases = group.members.filter(m => m !== group.primary)
      .map(m => `${m.team} (${m.league})`).join(", ");
  }
  return { groups, find: (league, team) => byLeague.get(league)?.get(team) };
}

export function linkParticipant(settings, league, participant, selected) {
  if (!selected) {
    delete participant.history;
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
  primary.history = { id, primary: true };
  participant.history = { id };
}
