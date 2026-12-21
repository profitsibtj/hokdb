export function collectHeroStats(matches, findHistory) {
  const heroes = new Map();
  let games = 0;

  function getHero(value) {
    const name = String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ");
    if (!/[\p{L}\p{N}]/u.test(name)) return null;
    const key = name.toLowerCase().replace(/[’‘]/g, "'");
    if (!heroes.has(key)) {
      heroes.set(key, {
        name, picks: 0, pickGames: 0, bans: 0, presence: 0, wins: 0,
        kills: 0, deaths: 0, assists: 0, kpSum: 0, kpGames: 0,
        teams: new Map(), players: new Map(),
        streak: 0, bigWin: 0, bigLoss: 0,
      });
    }
    return heroes.get(key);
  }

  const ordered = [...matches].sort((a, b) => a.timeMs - b.timeMs || a.id.localeCompare(b.id, "en", { numeric: true }));
  for (const match of ordered) {
    for (const game of [...match.games].sort((a, b) => a.gameNumber - b.gameNumber)) {
      if (game.winner !== match.teamA && game.winner !== match.teamB) continue;
      games += 1;
      const picked = new Map();
      const sides = [[match.teamA, game.playersA, game.clubA], [match.teamB, game.playersB, game.clubB]];
      for (const [side, players, club] of sides) {
        const team = club || side;
        const group = findHistory?.(match.league, team);
        const teamId = group?.id ?? team;
        const teamKills = players.reduce((sum, player) => sum + (player.kills || 0), 0);
        const picks = new Set();
        for (const player of players) {
          const hero = getHero(player.hero);
          if (!hero || picks.has(hero)) continue;
          picks.add(hero);
          hero.picks += 1;
          const win = Number(game.winner === side);
          // A mirror pick has no single outcome for this hero.
          picked.set(hero, picked.has(hero) ? 0 : win ? 1 : -1);
          hero.wins += win;
          const record = hero.teams.get(teamId) || {
            team: group?.primary.team ?? team, league: group?.primary.league ?? match.league, wins: 0, games: 0,
          };
          record.games++;
          record.wins += win;
          hero.teams.set(teamId, record);
          const name = player.player?.trim();
          if (name && name !== "Unknown player") {
            hero.players.set((findHistory && player.careerId) || player.playerId || team + "|" + name.toLowerCase(), name);
          }
          const { kills = 0, deaths = 0, assists = 0 } = player;
          hero.kills += kills;
          hero.deaths += deaths;
          hero.assists += assists;
          if (teamKills) {
            hero.kpSum += (kills + assists) / teamKills;
            hero.kpGames++;
          }
        }
      }
      const banned = new Set([...game.bansA, ...game.bansB].map(getHero).filter(Boolean));
      for (const [hero, outcome] of picked) {
        hero.pickGames += 1;
        if (!outcome || !Number.isFinite(match.timeMs)) continue;
        hero.streak = Math.sign(hero.streak) === outcome ? hero.streak + outcome : outcome;
        hero.bigWin = Math.max(hero.bigWin, hero.streak);
        hero.bigLoss = Math.max(hero.bigLoss, -hero.streak);
      }
      for (const hero of banned) hero.bans += 1;
      for (const hero of new Set([...picked.keys(), ...banned])) hero.presence += 1;
    }
  }

  const rate = count => games ? 100 * count / games : 0;
  return {
    games,
    heroes: [...heroes.values()].map((hero) => {
      const best = [...hero.teams.values()].sort((a, b) =>
        b.wins / b.games - a.wins / a.games || b.wins - a.wins || a.games - b.games || a.team.localeCompare(b.team)
      )[0];
      return {
        name: hero.name,
        picks: hero.picks,
        pickRate: rate(hero.pickGames),
        bans: hero.bans,
        banRate: rate(hero.bans),
        presence: rate(hero.presence),
        wins: hero.wins,
        winRate: hero.picks ? 100 * hero.wins / hero.picks : null,
        kda: !hero.picks ? null : hero.deaths ? (hero.kills + hero.assists) / hero.deaths : Infinity,
        kp: !hero.picks ? null : hero.kpGames ? 100 * hero.kpSum / hero.kpGames : 0,
        bestOn: best?.team ?? null,
        bestLeague: best?.league,
        streak: hero.streak || null,
        bigWin: hero.bigWin || null,
        bigLoss: hero.bigLoss || null,
        record: best ? `${best.wins}–${best.games - best.wins}` : "",
        players: hero.players.size,
        playerNames: [...hero.players.values()].sort().join(", "),
      };
    }),
  };
}
