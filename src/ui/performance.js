const rate = (w,n) => (100*w/n).toFixed(1)+"%";
const fmt = n => n.toLocaleString("en-US",{maximumFractionDigits:2});

export function performanceSeries(rows,playerId) {
  const seasons=new Map();
  for(const row of rows) {
    const players=playerId ? row.players.filter(p=>p.careerId===playerId) : row.players;
    if(!players.length) continue;
    const name=row.match.league;
    const s=seasons.get(name) || {name,games:0,wins:0,kills:0,deaths:0,assists:0,gold:0,damage:0};
    s.games++;
    if(row.won) s.wins++;
    for(const p of players) for(const key of ["kills","deaths","assists","gold","damage"]) s[key]+=p[key]||0;
    seasons.set(name,s);
  }
  return [...seasons.values()].map(s=>({
    name:s.name,games:s.games,wins:s.wins,wr:100*s.wins/s.games,
    kda:s.deaths?(s.kills+s.assists)/s.deaths:null,
    kills:s.kills/s.games,gold:s.gold/s.games,damage:s.damage/s.games
  }));
}

export function trendPanel(rows,playerId,esc) {
  const series=performanceSeries(rows,playerId);
  if(!series.length) return "";
  const labels={wr:"Win rate",kda:"KDA",kills:"Kills / game",gold:"Gold / game",damage:"Hero damage / game"};
  return `<section class="ins-card trend-panel"><div class="ins-tools"><h3>Performance trend</h3>
    <select aria-label="Performance metric" data-trend>${Object.entries(labels).map(([key,name])=>`<option value="${key}">${name}</option>`).join("")}</select></div>
    ${Object.keys(labels).map(key=>{
      const max=key==="wr"?100:Math.max(1,...series.map(s=>s[key]));
      return `<div data-metric="${key}" ${key==="wr"?"":"hidden"}>${series.map(s=>`<div class="trend-row">
        <span>${esc(s.name)} <small>· ${s.games} games</small></span>
        <span class="trend-track"><i style="width:${100*s[key]/max}%"></i></span>
        <strong>${key==="wr"?rate(s.wins,s.games):s[key]===null?"Deathless":fmt(s[key])}</strong>
      </div>`).join("")}</div>`;
    }).join("")}</section>`;
}

// One observation per game from the first hero's perspective.
export function heroPairs(rows,hero,synergy,sameLane=false) {
  const pairs=new Map();
  for(const r of rows) {
    if(!r.picks.includes(hero)) continue;
    const lane=r.players.find(p=>p.hero===hero)?.lane;
    const enemies=r.game[r.side==="A"?"playersB":"playersA"];
    const pool=synergy?r.picks:sameLane?enemies.filter(p=>lane && p.lane===lane).map(p=>p.hero):r.against;
    for(const name of new Set(pool)) {
      if(!name || name==="—" || name===hero) continue;
      const p=pairs.get(name)||{name,games:0,wins:0,rows:[]};
      p.games++;
      if(r.won) p.wins++;
      p.rows.push(r);
      pairs.set(name,p);
    }
  }
  return [...pairs.values()].sort((a,b)=>b.games-a.games||b.wins-a.wins||a.name.localeCompare(b.name));
}

const pairFilters={hero:null,other:"",lane:false,min:1};
export function pairPanel(rows,team,hero,esc,mode) {
  const filtered=rows.filter(r=>!team || r.team===team);
  const heroes=[...new Set(filtered.flatMap(r=>r.picks))].sort();
  if(!heroes.length) return "<p>No recorded picks yet.</p>";
  if(pairFilters.hero!==null) hero=pairFilters.hero;
  const options=heroes.map(h=>`<option ${hero===h?"selected":""}>${esc(h)}</option>`).join("");
  return `<section class="ins-card pair-panel">
    <div class="ins-tools"><label>Team<select data-draft-team><option value="">All teams</option>${[...new Set(rows.map(r=>r.team))].sort().map(t=>`<option ${t===team?"selected":""}>${esc(t)}</option>`).join("")}</select></label>
    <label>Hero<select data-pair-hero><option value="">Choose hero</option>${options}</select></label>
    ${mode==="with"?`<input type="hidden" data-pair-mode value="with">`:`<label>Opponent<select data-pair-mode><option value="against">All lanes</option><option value="lane">Same lane</option></select></label>`}
    <label>Second hero<select data-pair-other><option value="">All heroes</option></select></label>
    <label>Min games<input type="number" min="1" value="1" data-pair-min></label></div>
    <div data-pair-results></div></section>`;
}

export function bindPairs(root,rows,team,esc) {
  const panel=root.querySelector(".pair-panel");
  if(!panel) return;
  const find=name=>panel.querySelector("[data-pair-"+name+"]");
  const other=find("other"),result=find("results");
  const selected=rows.filter(r=>!team || r.team===team);
  if(find("mode").value!=="with" && pairFilters.lane) find("mode").value="lane";
  find("min").value=pairFilters.min;
  function draw() {
    const hero=find("hero").value,mode=find("mode").value;
    const pairs=heroPairs(selected,hero,mode==="with",mode==="lane");
    const choice=pairFilters.other;
    other.innerHTML='<option value="">All heroes</option>'+pairs.map(p=>`<option ${choice===p.name?"selected":""}>${esc(p.name)}</option>`).join("");
    if(!hero) {result.textContent="Choose a hero to see opponents and teammates.";return}
    const shown=pairs.filter(p=>(!other.value||other.value===p.name) && p.games>=Math.max(1,Number(find("min").value)||1));
    result.innerHTML=shown.map(p=>`<details><summary><span>${esc(hero)} ${mode==="with"?"+":"vs"} ${esc(p.name)}</span>
      <span>${p.games} games · ${p.wins}W ${p.games-p.wins}L</span><b>${rate(p.wins,p.games)}</b></summary></details>`).join("")||"No games for this selection.";
    result.querySelectorAll("details").forEach((d,i)=>d.ontoggle=()=>{
      if(!d.open || d.childElementCount>1) return;
      d.insertAdjacentHTML("beforeend",shown[i].rows.slice().reverse().map(r=>
        `<button class="ins-match" data-ins-match="${esc(r.match.id)}" data-game="${r.game.gameNumber}">${r.won?"WIN":"LOSS"} · ${esc(r.team)} vs ${esc(r.opponent)} · Game ${r.game.gameNumber}<small>${esc(r.match.league)} · ${esc(r.match.date)}</small></button>`).join(""));
    });
  }
  panel.onchange=()=>{
    pairFilters.hero=find("hero").value;
    pairFilters.other=other.value;
    pairFilters.min=find("min").value;
    pairFilters.lane=find("mode").value==="lane";
    draw();
  };
  draw();
}
