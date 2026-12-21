export function minutes(value) {
  const parts = String(value).trim().match(/^(\d+):([0-5]\d)$/);
  return parts ? Number(parts[1]) + Number(parts[2]) / 60 : 0;
}

export function gameSides(matches) {
  const sides = [];
  for (const match of matches) for (const game of match.games) {
    for (const side of ["A","B"]) {
      const other = side === "A" ? "B" : "A";
      const players = game["players"+side];
      const team = game["club"+side] || match["team"+side];
      const opponent = game["club"+other] || match["team"+other];
      const won = game.winner === match["team"+side];
      const picks = entries => entries.map(p => p.hero).filter(h => h && h !== "—");
      sides.push({match,game,side,team,opponent,won,players,blue:game.blueSide === side,
        picks:picks(players), against:picks(game["players"+other]),
        bans:game["bans"+side].filter(Boolean), bannedAgainst:game["bans"+other].filter(Boolean)});
    }
  }
  return sides;
}

export function advanced(entry, player, team, duration) {
  const stats = entry.extra ??= {pool:new Set(),time:0,damage:0,taken:0,gold:0,teamDamage:0,teamGold:0};
  if (player.hero && player.hero !== "—") stats.pool.add(player.hero);
  entry.pool = stats.pool.size;

  if (duration) {
    stats.time += duration;
    stats.damage += player.damage;
    stats.taken += player.damageTaken;
    stats.gold += player.gold;
  }
  stats.teamDamage += team.damage;
  stats.teamGold += team.gold;
}

export function rates(entry) {
  const s = entry.extra;
  const ratio = (a,b) => b ? a/b : null;
  return {gpm:ratio(s.gold,s.time),dpm:ratio(s.damage,s.time),dtpm:ratio(s.taken,s.time),
    damageShare:ratio(entry.damage*100,s.teamDamage),goldShare:ratio(entry.gold*100,s.teamGold),
    efficiency:ratio(entry.damage,entry.gold)};
}

export function ranked(rows, names) {
  const map = new Map();
  for (const row of rows) for (const name of names(row)) {
    if (!name) continue;
    const item = map.get(name) || {name,games:0,wins:0};
    item.games++;
    if (row.won) item.wins++;
    map.set(name,item);
  }
  return [...map.values()].sort((a,b)=>b.games-a.games || b.wins-a.wins || a.name.localeCompare(b.name));
}

export function records(rows, include = () => true) {
  const best = new Map(), runs = new Map(), pools = new Map(), pentas = new Map();
  function offer(title, value, name, row, label=value, lowest=false) {
    if (!value || !Number.isFinite(value)) return;
    const old = best.get(title);
    if (!old || (lowest ? value < old.value : value > old.value)) best.set(title,{title,value,label,name,row});
  }
  for (const row of rows) {
    const {game,players,won} = row;
    const length = minutes(game.duration);
    const kills = players.reduce((s,p)=>s+p.kills,0);
    for (const p of players.filter(include)) {
      if (!p.player || p.player === "Unknown player") continue;
      const id = p.careerId || p.playerId || p.player;
      const run = won ? (runs.get(id)||0)+1 : 0;
      runs.set(id,run);
      const pool = pools.get(id) || new Set();
      if (p.hero && p.hero !== "—") pool.add(p.hero);
      pools.set(id,pool);
      offer("Most kills",p.kills,p.player,row);
      offer("Highest damage",p.damage,p.player,row);
      offer("Winning streak",run,p.player);
      offer("Fastest game",length,p.player,row,game.duration,true);
      offer("Longest game",length,p.player,row,game.duration);
      offer("Hero pool",pool.size,p.player);
      const total = (pentas.get(id)||0) + (p.multiKills?.[5]||0);
      pentas.set(id,total);
      offer("Total penta kills",total,p.player);
      const kp = (p.kills+p.assists)/kills;
      offer("Kill participation",kp,p.player,row,(kp*100).toFixed(1)+"%");
    }
  }
  return [...best.values()];
}

export function audit(matches, settings) {
  const seen = new Map();
  return matches.map(match=>{
    const issues = [];
    const key = JSON.stringify([match.league,match.scheduledAt,...[match.teamA,match.teamB].sort()]);
    if (match.scheduledAt && seen.has(key)) {
      issues.push("Possible duplicate match");
      seen.get(key).add("Possible duplicate match");
    }
    const flags = new Set();
    seen.set(key,flags);
    const wins = [match.teamA,match.teamB].map(team=>match.games.filter(g=>g.winner===team).length);
    const [scoreA,scoreB] = match.recordedScores || [match.scoreA ?? 0,match.scoreB ?? 0];
    const goal = Math.ceil(Number(match.format.match(/\d+/)?.[0])/2);
    if (match.finished && !match.games.length) issues.push("Missing games");
    if (wins[0]!==scoreA || wins[1]!==scoreB || (goal && (Math.max(...wins)>goal || match.finished !== (Math.max(...wins)===goal))) || (goal && wins.every(w=>w>=goal))) issues.push("Series score or format");
    const picked = {A:new Set(),B:new Set()};
    for (const game of match.games) {
      const flag = message=>issues.push("G"+game.gameNumber+" · "+message);
      const players = [...game.playersA,...game.playersB];
      if (![match.teamA,match.teamB].includes(game.winner)) flag("Missing winner");
      if (match.games.filter(g=>g.gameNumber===game.gameNumber).length>1) flag("Duplicate game number");
      if (!minutes(game.duration)) flag("Missing duration");
      for (const [key,label] of [["mvp","MVP"],["firstBlood","First blood"]]) {
        const n = players.filter(p=>p[key]).length;
        if (n!==1) flag(label+" × "+n);
      }
      const ids = players.map(p=>p.playerId).filter(Boolean);
      if (new Set(ids).size!==ids.length) flag("Duplicate player");
      const heroes = players.map(p=>p.hero).filter(h=>h && h!=="—").map(h=>h.trim().toLowerCase());
      if (new Set(heroes).size!==heroes.length) flag("Duplicate hero");
      if (heroes.length!==10 || game.playersA.length!==5 || game.playersB.length!==5) flag("Incomplete lineup");
      for (const p of players) {
        if (!p.playerId) flag("Check roster · "+p.player);
        if (p.incomplete || !p.gold) flag("Check stats · "+p.player);
      }
      for (const side of ["A","B"]) for (const p of game["players"+side]) {
        if (settings[match.league]?.globalBanPick && picked[side].has(p.hero)) flag("Repeated pick · "+p.hero);
        picked[side].add(p.hero);
      }
    }
    issues.forEach(i=>flags.add(i));
    return {match,flags};
  });
}
