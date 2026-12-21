import { ranked, records, audit } from "./analytics.js";
import { collectMilestones } from "./milestones.js";

const pct = (n,d) => d ? (n*100/d).toFixed(1)+"%" : "—";
const count = value => value.toLocaleString("en-US");
const empty = '<small>No recorded data yet</small>';

export function insightViews(esc) {
  const card = (title,html) => `<section class="ins-card"><h3>${esc(title)}</h3>${html || empty}</section>`;
  const line = (a,b) => `<div class="ins-line"><span>${esc(a)}</span><b>${esc(b)}</b></div>`;
  const grid = html => `<div class="ins-grid">${html}</div>`;
  const list = (title,items,limit=6,win=true) => card(title, items.slice(0,limit).map(x=>line(x.name,win ? x.games+" · "+pct(x.wins,x.games) : x.games)).join(""));
  const action = (match,label,game="") => `<button class="ins-match" data-ins-match="${esc(match.id)}" data-game="${esc(game)}">${esc(label)}<small>${esc([match.date,match.teamA+" vs "+match.teamB,game && "Game "+game,match.league].filter(Boolean).join(" · "))}</small></button>`;
  const options = (names,current) => names.map(n=>`<option ${n===current?"selected":""}>${esc(n)}</option>`).join("");
  const unique = names => [...new Set(names)].sort();
  function recordBoard(rows,include) {
    const entries = records(rows,include);
    return grid(entries.map(x=>card(x.title,x.row ? action(x.row.match,x.name+" · "+count(x.label),x.row.game.gameNumber) : line(x.name,count(x.label)))).join("") || empty);
  }

  function draft(rows,team,hero,seasons) {
    const teams = unique(rows.map(r=>r.team));
    const heroes = unique(rows.flatMap(r=>r.picks));
    if (!teams.includes(team)) team="";
    if (!heroes.includes(hero)) hero="";
    const selected = rows.filter(r=>!team || r.team===team);
    const pools = new Map();
    for (const row of selected) for (const p of row.players) {
      const pool = pools.get(p.careerId) || {name:p.player, heroes:new Set()};
      if (p.hero && p.hero!=="—") pool.heroes.add(p.hero);
      pools.set(p.careerId,pool);
    }
    const picks = selected.filter(r=>!hero || r.picks.includes(hero));
    const pairs = r => r.picks.flatMap((a,i)=>r.picks.slice(i+1).filter(b=>!hero || a===hero || b===hero).map(b=>[a,b].sort().join(" + ")));
    const counters = ranked(picks,r=>r.picks.filter(p=>!hero || p===hero).flatMap(p=>r.against.map(v=>p+" vs "+v)));
    const sides = blue=>ranked(picks.filter(r=>r.blue===blue),r=>r.picks.filter(h=>!hero || h===hero));
    const trend = seasons.map(name=>{
      const games=selected.filter(r=>r.match.league===name);
      if (!games.length) return "";
      const most=ranked(games,r=>r.picks.filter(p=>!hero||p===hero))[0];
      const bans=games.filter(r=>r.bans.includes(hero || most?.name)).length;
      return line(name,(hero || most?.name || "—")+" · "+(most?.games||0)+" picks · "+bans+" bans");
    }).join("");
    return `<section class="draft-panel"><div class="ins-tools"><label>Team<select data-draft-team><option value="">All teams</option>${options(teams,team)}</select></label>
      <label>Hero<select data-draft-hero><option value="">All heroes</option>${options(heroes,hero)}</select></label>
      <small>Games · win rate. Matchups include all opposing heroes.</small></div>`+
      grid(list("Most picked",ranked(selected,r=>r.picks),10)+list("Most banned",ranked(selected,r=>r.bans),10,false)+
      list("Blue side",sides(true),10)+list("Red side",sides(false),10)+
      list("Synergy",ranked(picks,pairs),10)+list("Matchups",counters,10)+
      list("Player hero pools",[...pools.values()].map(p=>({name:p.name,games:p.heroes.size})).sort((a,b)=>b.games-a.games),1000,false)+card("Season trends",trend))+"</section>";
  }

  function profile(rows, roster, isPlayer, id, link) {
    const player = p=>p.careerId===id;
    const matches = [...new Set(rows.map(r=>r.match))];
    const heroes = ranked(rows,r=>isPlayer?r.players.filter(player).map(p=>p.hero):r.picks).filter(h=>h.name!=="—");
    const signature = [...heroes].sort((a,b)=>(b.wins+2)/(b.games+4)-(a.wins+2)/(a.games+4))[0];
    const wins = rows.filter(r=>r.won).length;
    const people=rows.flatMap(r=>r.players.filter(player));
    const sum=k=>people.reduce((n,p)=>n+p[k],0);
    const kda = ps=>{
      const d=ps.reduce((n,p)=>n+p.deaths,0);
      return d ? (ps.reduce((n,p)=>n+p.kills+p.assists,0)/d).toFixed(2) : "Perfect";
    };
    const titles = unique(rows.filter(r=>r.match.finished && r.match.phase !== "Group Stage" && /^grand final(s)?$/i.test(r.match.stage.trim()) &&
      (r.match.scoreA>r.match.scoreB?"A":"B")===r.side).map(r=>r.match.league));
    const seasons=unique([...rows.map(r=>r.match.league),...roster.map(p=>p.tournament)]);
    const history=seasons.map(name=>{
      const group=rows.filter(r=>r.match.league===name), w=group.filter(r=>r.won).length;
      const members=roster.filter(p=>p.tournament===name);
      const names=unique([...members.map(r=>r.team),...group.map(r=>r.team)]);
      const detail=isPlayer ? unique([...members.map(m=>m.name),...group.flatMap(r=>r.players.filter(player).map(p=>p.player))]).map(esc).join(" / ")
        :members.map(p=>link(p.careerId,p.name)+(p.isSubstitute?" (sub)":"")).join(" · ");
      return `<div class="ins-season"><strong>${esc(name)} · ${esc(names.join(", "))}</strong><p>${detail}</p>
        ${line(w+"W / "+(group.length-w)+"L",pct(w,group.length)+(isPlayer&&group.length?" · KDA "+kda(group.flatMap(r=>r.players.filter(player))):""))}
        <meter aria-label="Win rate" max="100" value="${group.length?100*w/group.length:0}"></meter></div>`;
    }).join("");
    let extra;
    if(isPlayer) {
      const events = collectMilestones(matches.map(m=>({...m,games:m.games.map(g=>({...g,playersA:g.playersA.filter(player),playersB:g.playersB.filter(player)}))})),true);
      extra = card("Milestones",events.map(e=>action(e.match,e.target+" "+e.stat,e.game)).join(""))+
        card("Awards",line("Game MVP",sum("mvp"))+line("First blood",sum("firstBlood")))+
        card("Signature hero",signature?line(signature.name,signature.games+" · "+pct(signature.wins,signature.games))+"<small>Win rate adjusted with two wins and two losses to balance small samples.</small>":"");
    } else {
      const opponents=ranked(rows,r=>[r.opponent]).sort((a,b)=>a.wins/a.games-b.wins/b.games);
      extra=list("Toughest opponents",opponents,3)+list("Best matchups",[...opponents].reverse(),3)+list("Most banned",ranked(rows,r=>r.bans),5,false);
    }
    return grid(card("Career",line("Games",rows.length)+line("Wins",wins+" · "+pct(wins,rows.length))+(isPlayer&&people.length?line("K / D / A",["kills","deaths","assists"].map(sum).join(" / "))+line("KDA",kda(people)):""))+
      list("Top heroes · games / win rate",heroes,5)+card("Trophy cabinet",titles.map(n=>line(n,"Champion")).join(""))+
      card("Season history",history)+extra+card("Recent matches",matches.slice(-6).reverse().map(m=>action(m,m.stage+" · "+m.scoreA+" – "+m.scoreB)).join("")))+
      (isPlayer?'<h3>Personal bests</h3>'+recordBoard(rows,player):"");
  }

  function auditView(matches,settings) {
    const results=audit(matches,settings);
    return Object.keys(settings).map(league=>{
      const data=results.filter(x=>x.match.league===league);
      const pending=data.filter(x=>!x.flags.size&&!x.match.finished&&!x.match.games.length).length;
      const issues=data.filter(x=>x.flags.size);
      if (!issues.length) return "";
      const good=data.length-pending-issues.length;
      return `<details class="ins-card"><summary>${esc(league)} · ${good}/${data.length} checked clean · ${pending} scheduled · ${issues.length} to review</summary>
        <progress value="${good}" max="${data.length||1}"></progress>
        ${issues.map(({match,flags})=>action(match,[...flags].join(" • "))).join("")}</details>`;
    }).join("");
  }
  return {recordBoard,draft,profile,auditView};
}
