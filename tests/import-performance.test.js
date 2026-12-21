import test from "node:test";
import assert from "node:assert/strict";
import { previewSheet } from "../src/ui/bulk-import.js";
import { heroPairs,performanceSeries } from "../src/ui/performance.js";
import { gameSides } from "../src/ui/analytics.js";

const lanes=["Clash","Jungle","Mid","Farm","Roam"];
const participants=[{team:"Alpha",abbreviation:"AA"},{team:"Beta",abbreviation:"BB"}];
const snapshot={matches:{},settings:{Cup:{participants}},rosters:new Map(participants.map(({team})=>
  ["Cup|"+team,lanes.map((lane,i)=>({id:team+i,name:team+i,lane}))]))};
const preview=(sheet,matches={})=>previewSheet(sheet,"Cup",{...snapshot,matches},{
  lanes,matchRosterName:(roster,name)=>roster.find(p=>p.name.toLowerCase()===name.toLowerCase())
});
const schedule=[["MATCH","TEAM A","TEAM B","PHASE","STAGE","DATE","START TIME","FORMAT"],
  ["M1","AA","Beta","Group Stage","Group B","11/04/25","17:00","BO3"]];
const fixture=preview(schedule)[0].match;
const header=["MATCH","TEAM","GAME","RESULTS","SIDE","BANNED","PICKED","PLAYER","K","D","A","GOLD","TIME","DATE"];
function game(n) {
  return Array.from({length:10},(_,i)=>[i?"":"M1",i===0?"AA":i===5?"BB":"",i?"":"GAME "+n,
    i<5?"WIN":"LOSS",i<5?"BLUE":"RED","", "Hero"+i,(i<5?"alpha":"beta")+i%5,1,1,2,10000,"15:00","2025-04-11"]);
}
const existing={"db-schedule-1":{...fixture,entryTime:"17:00",bracketOrder:3}};
test("bulk schedules, duplicates, invalid dates and existing results",()=>{
  assert.equal(fixture.dateISO,"2025-04-11");
  assert.ok(preview(schedule,existing)[0].error);
  assert.ok(preview([...schedule,["M2",...schedule[1].slice(1)]]).every(row=>row.error));
  assert.ok(preview([schedule[0],[...schedule[1].slice(0,5),"31/02/2026","17:00","BO3"]])[0].error);
  assert.ok(preview([header,...game(1)],{"db-match-1":fixture})[0].error);
});
test("bulk import retains schedule, ordered games, mixed-case roster, empty bans",()=>{
  const entry=preview([header,...game(1),...game(2)],existing)[0];
  assert.equal(entry.error,undefined);
  const m=entry.match;
  assert.equal(m.stage,"Group B");
  assert.equal(m.bracketOrder,3);
  assert.equal(m.games[1].playersB[4].player,"Beta4");
  assert.deepEqual([m.finished,m.scoreA,m.scoreB],[true,2,0]);
  assert.ok(preview([header,...game(1),...game(1)],existing)[0].error);
  assert.throws(()=>preview([header,...game(1).slice(1)],existing),/Missing MATCH/);
  assert.match(preview([header,...game(1).slice(0,9)],existing)[0].error,/10 player rows/);
});
test("hero matchup, same lane, synergy and player/team trends count games once",()=>{
  const m=preview([header,...game(1),...game(2)],existing)[0].match;
  const rows=gameSides([m]);
  assert.equal(heroPairs(rows,"Hero0",false).length,5);
  assert.equal(heroPairs(rows,"Hero0",true).length,4);
  const [enemy]=heroPairs(rows,"Hero0",false,true);
  assert.deepEqual([enemy.name,enemy.games,enemy.wins],["Hero5",2,2]);
  const own=rows.filter(r=>r.team==="Alpha");
  own.forEach(r=>r.players[0].careerId="key");
  assert.equal(performanceSeries(own,"key")[0].gold,10000);
  assert.equal(performanceSeries(own)[0].gold,50000);
  assert.equal(performanceSeries(own)[0].kda,3);
});
