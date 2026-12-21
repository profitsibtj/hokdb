import { minutes } from "./analytics.js";

const objectives = ["Tyrant","Shadow Tyrant","Overlord","Shadow Overlord","Tempest","Towers"];
const metrics = ["kills","deaths","assists","gold","damage","damageTaken"];
const percent = (n,d) => d ? n*100/d : null;

// Input is chronological, one row per team per game.
export function collectTeams(rows, identify) {
  const teams = new Map();
  for (const row of rows) {
    const {match,game,team,side,won,players,blue,picks} = row;
    const key = identify(match,team);
    if (!teams.has(key)) teams.set(key,{
      series:new Set(), wins:0, games:0, gw:0, blues:0, bw:0, streak:0, longest:0, worst:0,
      duration:0, timed:0, fb:0, pool:new Set(), total:{}, perMinute:{}, control:0, contested:0
    });
    const t = teams.get(key);
    t.team = team;
    t.league = match.league;
    if (match.finished && match["team"+side] === team && !t.series.has(match.id)) {
      t.series.add(match.id);
      t.wins += Number(side==="A" ? match.scoreA>match.scoreB : match.scoreB>match.scoreA);
    }
    t.games++;
    t.gw += Number(won);
    t.blues += Number(blue);
    t.bw += Number(blue && won);
    t.streak = won ? Math.max(0,t.streak)+1 : Math.min(0,t.streak)-1;
    t.longest = Math.max(t.longest,t.streak);
    t.worst = Math.max(t.worst,-t.streak);
    const time = minutes(game.duration);
    t.duration += time;
    if (time) t.timed++;
    t.fb += Number(players.some(p=>p.firstBlood));
    picks.forEach(hero=>t.pool.add(hero));
    for (const metric of metrics) {
      const sum = players.reduce((n,p)=>n+(p[metric] || 0),0);
      t.total[metric] = (t.total[metric] || 0)+sum;
      if (time) t.perMinute[metric] = (t.perMinute[metric] || 0)+sum;
    }
    for (const obj of objectives) {
      const count = game["objectives"+side]?.[obj] || 0;
      t.total[obj] = (t.total[obj] || 0)+count;
      if (obj !== "Towers") {
        t.control += count;
        t.contested += (game.objectivesA?.[obj] || 0)+(game.objectivesB?.[obj] || 0);
      }
    }
  }
  return Array.from(teams.values(), t=>{
    const n=t.series.size, g=t.games, s=t.total;
    return {
      team:t.team, league:t.league, Matches:n, W:t.wins, L:n-t.wins, "Win %":percent(t.wins,n),
      Games:g, GW:t.gw, GL:g-t.gw, "Game WR %":percent(t.gw,g), Diff:2*t.gw-g,
      Streak:t.streak, "Best W":t.longest, "Worst L":t.worst,
      "Avg time":t.timed ? Math.round(t.duration*60/t.timed) : null,
      "Blue WR %":percent(t.bw,t.blues), "Red WR %":percent(t.gw-t.bw,g-t.blues),
      KDA:s.deaths ? (s.kills+s.assists)/s.deaths : s.kills+s.assists ? Infinity : null,
      K:s.kills/g, D:s.deaths/g, A:s.assists/g, Gold:s.gold/g, "Hero DMG":s.damage/g,
      Taken:s.damageTaken/g, "FB %":percent(t.fb,g), "Hero pool":t.pool.size,
      GPM:t.duration ? t.perMinute.gold/t.duration : null,
      DPM:t.duration ? t.perMinute.damage/t.duration : null,
      KPM:t.duration ? t.perMinute.kills/t.duration : null,
      ...Object.fromEntries(objectives.map(name=>[name,s[name]/g])),
      "Control %":percent(t.control,t.contested)
    };
  });
}

const views = {
  Overview:["Matches","W","L","Win %","Games","GW","GL","Game WR %","Diff","Streak","Best W","Worst L","Avg time","Blue WR %","Red WR %"],
  Performance:["Games","KDA","K","D","A","Gold","Hero DMG","Taken","FB %","GPM","DPM","KPM","Hero pool"],
  Objectives:["Games",...objectives,"Control %"]
};
let view="Overview", phase="", side="", minimum=0, sort="Games", direction=-1;

function format(key,n) {
  if (n == null) return "—";
  if (n === Infinity) return "Perfect";
  if (key==="Streak") return Math.abs(n)+(n>0?"W":"L");
  if (key==="Avg time") return Math.floor(n/60)+":"+String(n%60).padStart(2,"0");
  if (key.endsWith("%")) return n.toFixed(1)+"%";
  return n.toLocaleString("en-US",{maximumFractionDigits:2});
}

export function teamStatsView(rows,identify,link,esc) {
  const phases = [...new Set(rows.map(r=>r.match.phase).filter(Boolean))];
  if (!phases.includes(phase)) phase="";
  const filtered = rows.filter(r=>(!phase || r.match.phase===phase) && (!side || r.blue===(side==="Blue")));
  const teams = collectTeams(filtered,identify).filter(t=>t.Games>=minimum);
  const columns = ["team",...views[view].filter(k=>!side || !["Matches","W","L","Win %","Blue WR %","Red WR %"].includes(k))];
  if (!columns.includes(sort)) {sort="Games"; direction=-1}
  teams.sort((a,b)=>{
    if (a[sort] == null || b[sort] == null) return Number(a[sort]==null)-Number(b[sort]==null);
    return direction*(sort==="team" ? a.team.localeCompare(b.team) : a[sort]-b[sort]) || a.team.localeCompare(b.team);
  });
  const select = (key,label,values,current)=>`<select aria-label="${label}" data-team-filter="${key}"><option value="">${label}</option>${values.map(v=>`<option ${v===current?"selected":""}>${esc(v)}</option>`).join("")}</select>`;
  return `<div class="ins-tools stats-switch team-tools">
    ${Object.keys(views).map(v=>`<button class="button button-secondary" data-team-view="${v}" aria-pressed="${v===view}">${v}</button>`).join("")}
    ${select("phase","All phases",phases,phase)}${select("side","All sides",["Blue","Red"],side)}
    <label>Min games<input type="number" min="0" value="${minimum}" data-team-filter="minimum"></label>
  </div>
  <section class="content-card"><div class="section-heading"><div><h2>Team stats</h2><p>${view==="Overview"?"Streaks count consecutive games. "+(side?"Series totals hidden for side filters.":"Match totals count completed series only."):view==="Objectives"?"Per game. Control excludes towers.":"Team averages per game. GPM, DPM and KPM use timed games only."}</p></div></div>
  <div class="module-table-wrap"><table class="module-table teams-summary"><thead><tr>
  ${columns.map(k=>`<th aria-sort="${sort===k?direction===1?"ascending":"descending":"none"}"><button data-team-sort="${k}">${k==="team"?"Team":k} ${sort===k?direction===1?"↑":"↓":"↕"}</button></th>`).join("")}</tr></thead>
  <tbody>${teams.map(t=>`<tr><td>${link(t.league,t.team)}</td>${columns.slice(1).map(k=>`<td>${format(k,t[k])}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${columns.length}">No recorded games for these filters.</td></tr>`}</tbody></table></div></section>`;
}

export function bindTeamStats(root,refresh) {
  root.querySelectorAll("[data-team-view]").forEach(b=>b.onclick=()=>{view=b.dataset.teamView;refresh()});
  root.querySelectorAll("[data-team-sort]").forEach(b=>b.onclick=()=>{
    const key=b.dataset.teamSort;
    direction=key===sort ? -direction : key==="team"?1:-1;
    sort=key;
    refresh();
  });
  root.querySelectorAll("[data-team-filter]").forEach(el=>el.onchange=()=>{
    const key=el.dataset.teamFilter;
    if (key==="phase") phase=el.value;
    if (key==="side") side=el.value;
    if (key==="minimum") minimum=Math.max(0,Math.floor(Number(el.value)||0));
    refresh();
  });
}
