import { importGameSheet } from "./match-sheet.js";
import { phasesFor, isKnockout, isRelay, eligibleTeams } from "./tournament-phases.js";

const normalize = v=>String(v??"").normalize("NFKC").trim().replace(/\s+/g," ").toUpperCase();
const fail = message=>{throw new Error(message)};
const cell = (value,key)=>{
  if(value instanceof Date) {
    if(key==="DATE") return value.toISOString().slice(0,10);
    return value.toISOString().slice(11,key.startsWith("START")?16:19);
  }
  if(typeof value==="number" && value>=0 && value<1 && ["TIME","DURATION","START","START TIME"].includes(key)) {
    const time=new Date(Math.round(value*86400)*1000).toISOString();
    return time.slice(11,key.startsWith("START")?16:19);
  }
  return String(value??"").trim().replace(/[\t\r\n]+/g," ");
};
function dateISO(value) {
  if(!value) return "";
  const parts=value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  const iso=parts ? [parts[3].padStart(4,"20"),parts[2].padStart(2,"0"),parts[1].padStart(2,"0")].join("-") : value;
  const date=new Date(iso+"T00:00:00Z");
  if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==iso) fail("Use YYYY-MM-DD or DD/MM/YYYY.");
  return iso;
}

export function previewSheet(data,league,snapshot,{lanes,matchRosterName}) {
  const config=snapshot.settings[league];
  if(!config) fail("Choose a tournament.");
  const start=data.findIndex(row=>row.map(normalize).includes("MATCH"));
  if(start<0) fail("Missing MATCH header.");
  const header=Array.from(data[start],normalize);
  const index=(...keys)=>header.findIndex(h=>keys.includes(h));
  const results=index("PLAYER")>=0;
  if(!results && index("HERO","PICKED","KILLS","K")>=0) fail("Missing PLAYER header in results.");
  if(results && (index("PICKED","HERO")<0 || index("TEAM")<0)) fail("Results need TEAM, PLAYER and PICKED.");
  if(!results && (index("TEAM A")<0 || index("TEAM B")<0)) fail("Schedules need TEAM A and TEAM B.");
  const groups=new Map();
  let code="";
  data.slice(start+1).forEach((row,i)=>{
    const cells=row.map((v,j)=>cell(v,header[j]));
    if(!cells.some(Boolean)) return;
    code=normalize(cells[index("MATCH")]) || (results?code:"");
    if(!code) fail("Missing MATCH at row "+(start+i+2));
    if(!groups.has(code)) groups.set(code,[]);
    groups.get(code).push(cells);
  });
  const resolve=value=>{
    const matches=config.participants.filter(p=>[p.team,p.abbreviation].some(n=>n && normalize(n)===normalize(value)));
    if(matches.length!==1) fail("Unknown or ambiguous team: "+(value||"blank"));
    return matches[0].team;
  };
  function parse(rows) {
    const field=(...names)=>{
      const i=index(...names);
      const values=[...new Set(rows.map(row=>row[i]).filter(Boolean))];
      if(values.length>1) fail("Conflicting "+names[0]);
      return values[0]||"";
    };
    if(results && rows.length%10) fail("Expected 10 player rows per game.");
    if(!results && rows.length!==1) fail("Duplicate MATCH code.");
    const getTeam=offset=>resolve(rows.slice(offset,offset+5).map(r=>r[index("TEAM")]).find(Boolean));
    let teamA=results?getTeam(0):resolve(field("TEAM A"));
    let teamB=results?getTeam(5):resolve(field("TEAM B"));
    if(teamA===teamB) fail("Teams must be different.");
    const date=dateISO(field("DATE"));
    if(!date) fail("Provide the match DATE to identify the fixture.");
    const phaseName=field("PHASE"),stage=field("STAGE");
    const candidates=Object.entries(snapshot.matches).filter(([,m])=>m.league===league &&
      [m.teamA,m.teamB].includes(teamA) && [m.teamA,m.teamB].includes(teamB) &&
      m.dateISO===date);
    const exact=candidates.filter(([,m])=>(!phaseName || normalize(m.phase)===normalize(phaseName)) && (!stage || normalize(m.stage)===normalize(stage)));
    if(candidates.length && exact.length!==1) fail("Ambiguous fixture or phase/stage mismatch. Check date and stage.");
    const [id,old]=exact[0]||[];
    if(old && (!results || !id.startsWith("db-schedule-"))) fail("Already recorded. Skipped.");
    if(old) ({teamA,teamB}=old);
    const phase=phasesFor(config).find(p=>normalize(p.name)===normalize(old?.phase||phaseName));
    if(!phase || (!old && (!stage || !date))) fail("No matching schedule. Supply DATE, PHASE and STAGE.");
    if(isRelay(phase)) fail("Use manual entry for regional relay games.");
    if(![teamA,teamB].every(t=>eligibleTeams(config,phase.name).includes(t))) fail("Team not eligible for this phase.");
    const format=normalize(old?.format||field("FORMAT","BO"));
    if(!/^BO[1357]$/.test(format)) fail("Use BO1, BO3, BO5 or BO7.");
    if(old && field("FORMAT","BO") && normalize(field("FORMAT","BO"))!==format) fail("Format differs from schedule.");
    const time=old?.entryTime||field("START","START TIME");
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail("Provide START TIME in HH:MM (WIB).");
    const link=field("LIVE","URL","STREAM URL");
    const streamUrl=old?.streamUrl || (normalize(link)==="LINK"?"":link);
    if(streamUrl && !/^https?:\/\/[^\s]+$/i.test(streamUrl)) fail("Invalid stream link.");
    const match={league,teamA,teamB,dateISO:old?.dateISO||date,time,format,streamUrl,
      phase:phase.name,stage:old?.stage||stage,knockout:isKnockout(phase),bracketOrder:old?.bracketOrder,
      matchNotes:old?.matchNotes||field("MATCH NOTES"),games:[],finished:false,scoreA:0,scoreB:0};
    if(!results) return match;
    const teams=Object.fromEntries(["A","B"].map(side=>{
      const name=match["team"+side];
      const roster=snapshot.rosters.get(league+"|"+name)||[];
      return [side,{name,roster,aliases:[name,config.participants.find(p=>p.team===name).abbreviation],
        rosterNames:new Set(roster.map(p=>normalize(p.name))),used:new Set()}];
    }));
    for(let i=0;i<rows.length;i+=10) {
      const chunk=rows.slice(i,i+10);
      const gameNumber=i/10+1;
      if(match.finished) fail("Extra game after series win.");
      const gameCol=index("GAME");
      if(gameCol<0 && rows.length>10) fail("Include GAME numbers for a multi-game series.");
      if(gameCol>=0 && !chunk.some(row=>row[gameCol])) fail("Missing GAME number at game "+gameNumber);
      if(gameCol>=0) for(const row of chunk) {
        const label=normalize(row[gameCol]);
        if(label && Number(label.replace(/^GAME\s*/,""))!==gameNumber) fail("Check GAME sequence at game "+gameNumber);
      }
      const picks=()=>lanes.map(lane=>({lane,multiKills:{},kills:0,deaths:0,assists:0,gold:0,damage:0,damageTaken:0}));
      const draft=importGameSheet([header,...chunk].map(r=>r.join("\t")).join("\n"),{
        teams,game:{gameNumber,picksA:picks(),picksB:picks(),bansA:[],bansB:[],duration:"—"},
        matchPlayer:(side,name,lane)=>matchRosterName(teams[side].roster,name,lane)||fail("Check roster: "+name)
      });
      if(!draft.winner || !draft.blueSide) fail("Missing RESULT or SIDE in game "+gameNumber);
      const game={gameNumber,winner:draft.winner,blueSide:draft.blueSide,duration:draft.duration};
      const heroes=new Set();
      const banned=new Set([...draft.bansA,...draft.bansB].filter(Boolean).map(normalize));
      for(const side of ["A","B"]) {
        const players=draft["picks"+side],bans=draft["bans"+side];
        if(new Set(players.map(p=>p.playerId)).size!==5) fail("Duplicate player in game "+gameNumber);
        if(new Set(bans.filter(Boolean).map(normalize)).size!==bans.filter(Boolean).length) fail("Duplicate ban.");
        for(const p of players) {
          const hero=normalize(p.hero);
          if(banned.has(hero)) fail("Hero is both banned and picked: "+p.hero);
          if(heroes.has(hero) || (config.globalBanPick && teams[side].used.has(hero))) fail("Repeated pick: "+p.hero);
          heroes.add(hero);
          teams[side].used.add(hero);
        }
        game["players"+side]=players;
        game["bans"+side]=bans;
        game["objectives"+side]=draft["objectives"+side];
        game["banNotes"+side]="";
      }
      match.games.push(game);
      match[draft.winner===teamA?"scoreA":"scoreB"]++;
      match.finished=Math.max(match.scoreA,match.scoreB)>Number(format.slice(2))/2;
    }
    return match;
  }
  const entries=[],seen=new Map();
  for(const [label,rows] of groups) {
    try {
      const match=parse(rows);
      const key=JSON.stringify([match.dateISO,...[match.teamA,match.teamB].sort(),normalize(match.phase),normalize(match.stage)]);
      const entry={label,match};
      if(seen.has(key)) entry.error=seen.get(key).error="Duplicate fixture in file.";
      entries.push(entry);
      seen.set(key,entry);
    } catch(e) {entries.push({label,error:e.message})}
  }
  return entries;
}
