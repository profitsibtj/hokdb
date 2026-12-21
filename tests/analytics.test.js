import test from "node:test";
import assert from "node:assert/strict";
import { advanced, audit, gameSides, minutes, ranked, rates, records } from "../src/ui/analytics.js";
import { collectMilestones } from "../src/ui/milestones.js";
import { insightViews } from "../src/ui/insights.js";

function match() {
  const players = start => Array.from({length:5},(_,i)=>({
    player:"P"+(i+start), playerId:i+start, careerId:"id"+(i+start), hero:"H"+(i+start),
    kills:1,deaths:0,assists:1,gold:1000,damage:2000,damageTaken:500,
    firstBlood:i+start===1,mvp:i+start===2
  }));
  const game = {gameNumber:1,playersA:players(1),playersB:players(6),bansA:["A"],bansB:["B"],blueSide:"B",duration:"12:30",winner:"Alpha"};
  return {id:"m",league:"Spring",stage:"Grand Final",phase:"Playoffs",timeMs:1,scheduledAt:"2026-04-12",teamA:"Alpha",teamB:"Beta",scoreA:1,scoreB:0,format:"BO1",finished:true,games:[game]};
}

test("advanced rates include untimed games only in career totals",()=>{
  const entry={damage:4000,gold:2000};
  const p=match().games[0].playersA[0];
  for(const time of ["12:30","12:60"]) advanced(entry,p,{damage:10000,gold:5000},minutes(time));
  assert.deepEqual(rates(entry),{dpm:160,gpm:80,dtpm:40,damageShare:20,goldShare:20,efficiency:2});
  assert.equal(entry.pool,1);

});

test("draft keeps sides, bans and opposing picks separate",()=>{
  const [a,b]=gameSides([match()]);
  assert.equal(b.blue,true);
  assert.deepEqual(a.bannedAgainst,["B"]);
  assert.deepEqual(a.against,b.picks);
  assert.equal(ranked([a,b],r=>r.picks)[0].wins,1);
  const view=insightViews(String).draft([a,b],"Alpha","H1",["Spring"]);
  const bans=view.split("<h3>Most banned</h3>")[1].split("</section>")[0];
  assert.match(bans,/>A<\/span>/);
  assert.doesNotMatch(bans,/>B<\/span>/);
  assert.match(view,/H1 vs H6/);
  assert.match(view,/H1 \+ H2/);
});

test("audit flags duplicate matches, invalid scores and missing or doubled results",()=>{
  const a=match(), b=match();
  const pending={...a,finished:false,games:[],scoreA:undefined,scoreB:undefined};
  assert.equal(audit([pending],{})[0].flags.size,0);
  assert.equal(audit([a],{})[0].flags.size,0);
  b.recordedScores=[0,1];
  b.games[0].playersA[0].mvp=true;
  b.games[0].playersA[0].firstBlood=false;
  b.games[0].playersB[0].hero="H1";
  b.games[0].playersB[0].playerId=null;
  const result=audit([a,b],{});
  assert.ok(result[0].flags.has("Possible duplicate match"));
  for(const name of ["Series score","MVP","First blood","Duplicate hero","Check roster"])
    assert.ok([...result[1].flags].some(flag=>flag.includes(name)));
});

test("linked players keep streaks and milestones after renames, unrelated names stay separate",()=>{
  const a=match(), b=match();
  const p=a.games[0].playersA[0], q=b.games[0].playersA[0];
  b.league="Fall"; b.id="next"; b.timeMs=2;
  p.kills=q.kills=51;
  q.player="Another"; q.playerId=100;
  const rows=gameSides([a,b]);
  const streak=()=>records(rows,x=>x===p||x===q).find(x=>x.title==="Winning streak").value;
  assert.equal(streak(),2);
  assert.equal(collectMilestones([a,b],true)[0].match.id,"next");
  q.player=p.player; q.careerId="different";
  assert.equal(streak(),1);
  assert.equal(collectMilestones([a,b],true).length,0);
});

test("audit hides clean, empty and scheduled-only seasons and clears after correction",()=>{
  const clean=match(), pending={...match(),league:"Upcoming",finished:false,games:[],scoreA:0};
  const review={...match(),league:"Fall"};
  const settings={Spring:{},Fall:{},Upcoming:{},Empty:{}};
  const report=()=>insightViews(String).auditView([clean,pending,review],settings);
  assert.equal(report(),"");
  review.games[0].playersA[1].mvp=false;
  assert.match(report(),/Fall/);
  assert.doesNotMatch(report(),/Spring|Upcoming|Empty/);
  review.games[0].playersA[1].mvp=true;
  assert.equal(report(),"");
});

test("career records do not link a cumulative total to one game",()=>{
  const a=match(), b=match();
  b.games[0].playersA[0].hero="New hero";
  a.games[0].playersA[0].multiKills={5:1};
  const board=records(gameSides([a,b]));
  assert.equal(board.find(r=>r.title==="Hero pool").value,2);
  for (const title of ["Hero pool","Winning streak","Total penta kills"]) {
    assert.equal(board.find(r=>r.title===title).row,undefined);
  }
  assert.equal(board.find(r=>r.title==="Most kills").row.game.gameNumber,1);
});
