export const milestones = {
  kills: { label: "Kills", step: 100 },
  assists: { label: "Assists", step: 500 },
  games: { label: "Games", step: 100 },
  wins: { label: "Wins", step: 100 },
};

export function collectMilestones(matches, allTime = false) {
  const totals = new Map();
  const events = [];
  const ordered = matches.filter(match => Number.isFinite(match.timeMs))
    .sort((a, b) => a.timeMs - b.timeMs || a.id.localeCompare(b.id, "en", { numeric: true }));
  for (const match of ordered) {
    const games = [...match.games].sort((a, b) => a.gameNumber - b.gameNumber);
    for (const game of games) {
      if (game.winner !== match.teamA && game.winner !== match.teamB) continue;
      for (const side of ["A", "B"]) {
        const team = match["team" + side];
        const opponent = side === "A" ? match.teamB : match.teamA;
        for (const player of game["players" + side]) {
          if (!player.player || player.player === "Unknown player") continue;
          const name = player.player.normalize("NFKC").trim().toLowerCase();
          const key = allTime ? player.careerId || name : JSON.stringify([match.league, player.playerId || [team, name]]);
          const stats = totals.get(key) || {};
          const values = { kills: player.kills, assists: player.assists, games: 1, wins: Number(game.winner === team) };
          for (const [stat, { step }] of Object.entries(milestones)) {
            const before = stats[stat] || 0;
            const value = values[stat];
            if (!Number.isFinite(value) || value <= 0) continue;
            stats[stat] = before + value;
            const next = count => count < 100 ? 100 : (Math.floor(count / step) + 1) * step;
            for (let target = next(before); target <= stats[stat]; target = next(target)) {
              events.push({ match, team, opponent, name: player.player, game: game.gameNumber, stat, target });
            }
          }
          totals.set(key, stats);
        }
      }
    }
  }
  return events.reverse();
}
