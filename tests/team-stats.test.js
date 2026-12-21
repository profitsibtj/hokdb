import test from "node:test";
import assert from "node:assert/strict";
import {gameSides} from "../src/ui/analytics.js";
import {collectTeams} from "../src/ui/team-stats.js";

const series = {
  id:"1", league:"Cup", teamA:"Alpha", teamB:"Beta", scoreA:2, scoreB:1, finished:true,
  games:["Alpha","Beta","Alpha"].map((winner,i)=>({
    winner, blueSide:i===1?"B":"A", duration:i?"10:00":"",
    playersA:[{hero:"Hero",kills:3,deaths:1,assists:2,gold:5000,firstBlood:true}],
    playersB:[], bansA:[], bansB:[], objectivesA:{Tyrant:2,Towers:5}, objectivesB:{Tyrant:1}
  }))
};
const identify=(_,team)=>team;

test("BO3 counts one series, side wins, timed rates and neutral objectives",()=>{
  const [a,b]=collectTeams(gameSides([series]),identify);
  assert.deepEqual([a.Matches,a.W,a.Games,a.GW,a.Streak,b.L,b.Streak],[1,1,3,2,1,1,-1]);
  assert.equal(a["Blue WR %"],100);
  assert.equal(a["Red WR %"],0);
  assert.equal(a.GPM,500);
  assert.equal(a.KDA,5);
  assert.equal(a["Control %"],200/3);
  assert.equal(a["Hero pool"],1);
});

test("linked teams share games but unfinished series do not add a match win",()=>{
  const next={...series,id:"2",finished:false,league:"Next",teamA:"Alias",
    games:[{...series.games[0],winner:"Alias"}]};
  const [a]=collectTeams(gameSides([series,next]),(_,team)=>team==="Alias"?"Alpha":team);
  assert.deepEqual([a.team,a.Matches,a.W,a.Games,a.GW,a.Streak],["Alias",1,1,4,3,2]);
});
