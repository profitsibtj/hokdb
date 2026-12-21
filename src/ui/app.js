import { calendarEvents, calendarView, bindCalendar, calendarFields, readCalendar } from "./calendar.js";
import { openImport } from "./import-dialog.js";
import { trendPanel, pairPanel, bindPairs } from "./performance.js";
import { teamStatsView, bindTeamStats } from "./team-stats.js";
import { insightViews } from "./insights.js";
import { advanced, rates, minutes, gameSides, records } from "./analytics.js";
import { formats, phasesFor, stageOptions, entryFor, eligibleTeams, isTable, isKnockout, isRelay, isDouble, readStage } from "./tournament-phases.js";
import { phaseEditor, bindPhaseEditor, readPhaseEditor, participantFields, syncParticipantGroups } from "./phase-editor.js";
import { renderEncyclopedia } from "./encyclopedia.js";
import { importGameSheet } from "./match-sheet.js";
import { drawBracket, buildPlayoffBracket, formatPlayoffStage, hasBracketSide } from "./playoff-bracket.js";
import { buildTeamHistory, linkParticipant, suggestAbbreviation } from "./team-history.js";
import { collectHeroStats } from "./hero-stats.js";
import { collectMilestones, milestones } from "./milestones.js";

const insights = insightViews(escapeHTML);
let pairMode="";
let advancedMode=false, playerRole="", minGames=0, draftTeam="", draftHero="";
const defaultCareer = name => "name:"+normalizedEntryName(name);

function profileLink(id,name) {
  if (!id || name==="Unknown player") return escapeHTML(name);
  return `<button type="button" class="ins-link" data-career="${escapeHTML(id)}">${escapeHTML(name)}</button>`;
}

function teamLink(league,team,label=team) {
  const group=teamHistory.find(league,team);
  return group ? `<button type="button" class="ins-link" data-team-profile="${escapeHTML(group.id)}">${escapeHTML(label)}</button>` : escapeHTML(label);
}

function seasonRows(league) {
  return gameSides(getRecordedMatches(league).sort((a,b)=>a.timeMs-b.timeMs || a.id.localeCompare(b.id,"en",{numeric:true})));
}

function insightTools(page) {
  const toggle=(name,active)=>`<button class="button button-secondary" data-ins-mode="${name}" aria-pressed="${active}">${name}</button>`;

  if (page==="draft") return `<div class="ins-tools stats-switch">${toggle("Overview",!pairMode)}${toggle("Hero matchup",pairMode==="against")}${toggle("Hero synergy",pairMode==="with")}</div>`;
  if (page!=="players") return "";
  return `<div class="ins-tools stats-switch">${toggle("Basic",!advancedMode)}${toggle("Advanced",advancedMode)}
    <label><span class="sr-only">Role</span><select data-ins-role><option value="">All roles</option>${lanes.map(l=>`<option ${l===playerRole?"selected":""}>${l}</option>`).join("")}</select></label>
    <label>Min games<input type="number" min="0" step="1" value="${minGames}" data-min-games></label>
    </div>`;
}

function bindInsights(page,league) {
  const redraw=()=>renderModulePage(page,league);
  for (const button of pageContent.querySelectorAll("[data-ins-mode]")) button.onclick=()=>{
    if (page==="draft") pairMode=({"Hero matchup":"against","Hero synergy":"with"})[button.dataset.insMode] || "";
    if (page==="players") {
      advancedMode=button.dataset.insMode==="Advanced";
      playerStatsSort={key:advancedMode?"games":"kda",direction:"desc"};
    }
    redraw();
  };
  for (const [selector,change] of [
    ["[data-ins-role]",v=>playerRole=v],["[data-min-games]",v=>minGames=Math.max(0,Math.floor(Number(v)||0))],
    ["[data-draft-team]",v=>draftTeam=v],["[data-draft-hero]",v=>draftHero=v]
  ]) pageContent.querySelector(selector)?.addEventListener("change",e=>{change(e.target.value);redraw()});
}

function openInsights(title,html) {
  let dialog=document.querySelector("#ins-dialog");
  if (!dialog) {
    dialog=document.createElement("dialog");
    dialog.id="ins-dialog";
    dialog.setAttribute("aria-labelledby","ins-title");
    document.body.append(dialog);
    dialog.onclick=e=>{if(e.target===dialog || e.target.closest("[data-ins-close]")) dialog.close()};
    dialog.onclose=()=>dialog.remove();
  }
  dialog.innerHTML=`<div class="ins-inner"><header><h2 id="ins-title">${escapeHTML(title)}</h2><button type="button" class="icon-button" aria-label="Close" data-ins-close>×</button></header>${html}</div>`;
  if(!dialog.open) dialog.showModal();
  dialog.querySelector(".ins-inner").scrollTop=0;
  return dialog;
}

function identityEditor(members,roster) {
  if (!productionDatabaseAdapter?.canWrite || !members.length) return "";
  const choices=roster.filter(p=>playerRoles.includes(p.lane)).sort((a,b)=>a.name.localeCompare(b.name));
  const option=p=>`<option value="${escapeHTML(p.id)}">${escapeHTML([p.name,p.team,p.tournament,p.role,p.identity].filter(Boolean).join(" · "))}</option>`;
  return `<details class="ins-card"><summary>Manage player identity</summary>
    <p>Choose the roster entry to change, then select another player to share their career history. To split two players with the same nickname, choose “Separate as a new player”. Only the selected entry moves.</p>
    <form class="ins-tools" data-identity><label>1. Roster entry to change<select name="source" required><option value="">Choose tournament and player</option>${members.map(option).join("")}</select></label>
    <label>2. Link to<select name="target" required><option value="">Choose identity</option><option value="new">Separate as a new player</option>
    ${choices.map(option).join("")}</select></label><button class="button button-primary">Save identity</button><output></output></form></details>`;
}

function showProfile(id,isPlayer) {
  const roster=collectRoster("all");
  const group=teamHistory.groups.get(id);
  const inTeam=(league,team)=>teamHistory.find(league,team)?.id===id;
  const members=roster.filter(p=>isPlayer?p.careerId===id:inTeam(p.tournament,p.team));
  const rows=seasonRows("all").filter(r=>isPlayer?r.players.some(p=>p.careerId===id):inTeam(r.match.league,r.team));
  const name=isPlayer ? rows.at(-1)?.players.find(p=>p.careerId===id)?.player || members[0]?.name : group?.label;
  const dialog=openInsights((name||"Unknown")+" · "+(isPlayer?"Player":"Team")+" profile",
    (isPlayer?identityEditor(members,roster):"")+trendPanel(rows,isPlayer?id:null,escapeHTML)+insights.profile(rows,members,isPlayer,id,profileLink));
  dialog.querySelector("[data-trend]")?.addEventListener("change",e=>{
    dialog.querySelectorAll("[data-metric]").forEach(panel=>panel.hidden=panel.dataset.metric!==e.target.value);
  });
  dialog.querySelector("[data-identity]")?.addEventListener("submit",async e=>{
    e.preventDefault();
    const form=e.currentTarget;
    const source=form.elements.source.value, target=form.elements.target.value;
    const career=target==="new"?"id:"+crypto.randomUUID():roster.find(p=>p.id===target)?.careerId;
    if (!career || career===id) {form.querySelector("output").textContent="Already linked";return}
    form.querySelector("button").disabled=true;
    try {
      await productionDatabaseAdapter.setCareer(source,career);
      dialog.close();
      await finishDatabaseWrite("Player identity updated.");
    } catch(error) {
      form.querySelector("output").textContent=error.message;
      form.querySelector("button").disabled=false;
    }
  });
}

document.addEventListener("click",e=>{
  if (e.target.closest("[data-calendar]")) {
    const league = activePage==="matches" ? getSelectedLeague() : document.querySelector("[data-module-league]")?.value || "all";
    const events = calendarEvents(tournamentSettings,Object.entries(matchDetails).map(([id,m])=>({...m,id})));
    const dialog = openInsights("Tournament calendar",calendarView(events,league,escapeHTML));
    bindCalendar(dialog,events,league,escapeHTML);
    return;
  }
  const button=e.target.closest("[data-career],[data-team-profile],[data-ins-match]");
  if(!button) return;
  const {career,teamProfile,insMatch,game}=button.dataset;
  if(insMatch) {
    document.querySelector("#ins-dialog")?.close();
    openMatchDetails(insMatch);
    if(game) detailModal.querySelector(`[data-game-toggle="${CSS.escape(game)}"]`)?.scrollIntoView({block:"start"});
  } else showProfile(career || teamProfile,!!career);
});

const pageLabels = {
  matches: "Matches",
  tournaments: "Tournaments",
  standings: "Standings",
  players: "Player stats",
  teams: "Team stats",
  draft: "Draft analytics",
  heroes: "Hero stats",
  roster: "Roster",
  compare: "Head to head",
  awards: "Achievements",
  encyclopedia: "Encyclopedia",
};

const pageContent = document.querySelector("#page-content");
const bracketObserver = new ResizeObserver(entries => entries.forEach(({ target }) => drawBracket(target)));
const startingContent = pageContent.innerHTML;
const navItems = [...document.querySelectorAll(".nav-item")];
const mobilePage = document.querySelector("#mobile-page");
mobilePage.addEventListener("change", () => {
  setPage(mobilePage.value);
  window.scrollTo(0, 0);
});
const modal = document.querySelector("#match-modal");
const adminAccessModal = document.querySelector("#admin-access-modal");
const detailModal = document.querySelector("#detail-modal");
const appShell = document.querySelector("#app-shell");
const accessGate = document.querySelector("#access-gate");
const toast = document.querySelector("#toast");
let productionDatabaseAdapter = null;
let toastTimeout;
let realtimeRefreshTimer;
let refreshRequest = 0;
let activeRefresh = 0;
let addingParticipant = false;
let editingMatchId = "";
let currentDetailMatchId = "";
const collapsedGames = new Set();
let currentEntryGame = 1;
let entryGameDrafts = [];
let pendingAdminAction = null;
let leagueTeams = {};
let tournamentSettings = {};
let teamHistory = buildTeamHistory(tournamentSettings);
const teamRosters = new Map();
const qualificationRoutes = ["Open Qualifier", "Invited", "Qualified", "Wildcard", "Closed Qualifier", "Group Stage"];

const lanes = ["Clash Lane", "Jungle", "Mid Lane", "Farm Lane", "Roam"];
const playerRoles = [...lanes, "Fill"];
const rosterRoles = [...playerRoles, "Coach", "Analyst", "Manager"];
const laneIconKeys = {
  "Clash Lane": "clash",
  Jungle: "jungle",
  "Mid Lane": "mid",
  "Farm Lane": "farm",
  Roam: "roam",
  Fill: "fill",
};
const heroOptions = [...new Set([
  "Allain", "Angela", "Arli", "Augran", "Biron", "Charlotte", "Consort Yu", "Da Qiao",
  "Daji", "Dharma", "Dolia", "Dyadia", "Gan & Mo", "Garo", "Guiguzi", "Hou Yi", "Jing",
  "Kui", "Lady Zhen", "Li Xin", "Liu Shan", "Loong", "Luban No. 7", "Mai Shiranui",
  "Marco Polo", "Mayene", "Musashi", "Nakoruru", "Pei", "Shangguan", "Sun Ce", "Zhang Fei",
  "Arthur", "Bian Que", "Cai Wenji", "Diao Chan", "Erin", "Gongsun Li", "Han Xin",
  "Li Bai", "Lu Bu", "Luna", "Mulan", "Mozi", "Nezha", "Sun Bin", "Wukong",
  "Xiang Yu", "Ying", "Yuhuan", "Zhuang Zhou", "Zilong", "Dun", "Huang Zhong",
  "Liu Bang", "Zhou Yu", "Dian Wei", "Xiahou Dun", "Lady Sun", "Ming", "Sima Yi",
  "Zhang Liang", "Zhang Fei", "Donghuang", "Yaria", "Lam", "Dolia", "Augran",
])].sort();

function renderLaneLabel(lane, short = false) {
  const label = short ? String(lane).replace(" Lane", "") : String(lane);
  const iconKey = laneIconKeys[lane];
  if (!iconKey) return escapeHTML(label);
  return `<span class="lane-label"><span class="lane-icon lane-icon-${iconKey}" aria-hidden="true"></span><span>${escapeHTML(label)}</span></span>`;
}

function normalizeRosterRole(role) {
  if (role === "Substitute" || role === "Flex") return "Fill";
  return rosterRoles.includes(role) ? role : "Fill";
}

function normalizeSecondaryRole(role, primaryRole) {
  const normalized = role === "Flex" ? "Fill" : role;
  return playerRoles.includes(normalized) && normalized !== primaryRole ? normalized : "";
}

function renderRoleOptions(selectedRole, includeStaff = true) {
  const options = includeStaff ? rosterRoles : playerRoles;
  return options.map((role) => `<option value="${escapeHTML(role)}" ${role === selectedRole ? "selected" : ""}>${escapeHTML(role)}</option>`).join("");
}

function renderSecondaryRoleOptions(selectedRole = "", primaryRole = "") {
  return `<option value="">No second role</option>${playerRoles.map((role) => `<option value="${escapeHTML(role)}" ${role === selectedRole ? "selected" : ""} ${role === primaryRole ? "disabled" : ""}>${escapeHTML(role)}</option>`).join("")}`;
}

function canPlayLane(player, lane) {
  return player.role === lane || player.secondaryRole === lane || player.role === "Fill" || player.secondaryRole === "Fill";
}

function findRosterPlayerForLane(roster, lane, usedIds = new Set()) {
  const available = roster.filter((player) => !usedIds.has(player.id) && canPlayLane(player, lane));
  return available.find((player) => !player.isSubstitute && player.role === lane)
    || available.find((player) => !player.isSubstitute && player.secondaryRole === lane)
    || available.find((player) => !player.isSubstitute)
    || available.find((player) => player.role === lane)
    || available.find((player) => player.secondaryRole === lane)
    || available[0];
}

function calculatePlayerKp(players, player) {
  const teamKills = players.reduce((total, entry) => total + (Number(entry.kills) || 0), 0);
  return teamKills ? Math.round(((Number(player.kills) + Number(player.assists)) / teamKills) * 100) : 0;
}

let matchDetails = {};
let leagueOptions = [];
let activePage = "matches";
const matchesPerPage = 10;
const matchPages = { upcoming: 1, result: 1 };
let matchResultsQuery = "";
let comparisonMode = "teams";
let refreshComparison = null;
const comparisonSelections = new Map();
let standingsStage = "";
let playerStatsSort = { key: "kda", direction: "desc" };
let heroStatsSort = { key: "presence", direction: "desc" };
let heroStatsSearch = "";
const playerStatsFilters = {};
const themeStorageKey = "hokdb_color_theme";
const tournamentHighlightKey = "hokdb_highlighted_tournament";
let highlightedTournament = "";
try { highlightedTournament = localStorage.getItem(tournamentHighlightKey) || ""; } catch { /* Storage unavailable. */ }
let openTournament = highlightedTournament;

function rosterKey(tournament, team) {
  return `${tournament}|${team}`;
}

function getTeamRoster(tournament, team) {
  const key = rosterKey(tournament, team);
  if (!teamRosters.has(key)) teamRosters.set(key, []);
  return teamRosters.get(key);
}

function formatDatabaseDate(value, includeTime = false) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const dateText = new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Jakarta"
  }).format(date);
  if (!includeTime) return dateText;
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: "Asia/Jakarta"
  }).format(date);
}

function getMatchInstant(match) {
  if (match.scheduledAt) {
    const instant = new Date(match.scheduledAt);
    if (!Number.isNaN(instant.getTime())) return instant;
  }
  const date = match.dateISO || toDateInputValue(match.date);
  const rawTime = String(match.entryTime || match.time || "").trim();
  const time = rawTime.match(/(\d{1,2})[:.](\d{2})(?:\s*(AM|PM))?/i);
  if (!date || !time) return null;
  let hours = Number(time[1]);
  if (time[3]) {
    hours %= 12;
    if (time[3].toUpperCase() === "PM") hours += 12;
  }
  const instant = new Date(`${date}T${String(hours).padStart(2, "0")}:${time[2]}:00+07:00`);
  return Number.isNaN(instant.getTime()) ? null : instant;
}

function getMatchLocalDate(match) {
  const instant = getMatchInstant(match);
  return instant ? formatDatabaseDate(instant) : match.date || "";
}

function getMatchLocalTime(match) {
  const instant = getMatchInstant(match);
  return instant ? formatDatabaseDate(instant, true) : match.time || "";
}

function getMatchLocalDateParts(match) {
  const instant = getMatchInstant(match);
  if (!instant) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Jakarta"
  }).formatToParts(instant).map(({ type, value }) => [type, value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

function getGmt7Parts(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date).map(({ type, value: part }) => [type, part]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

function normalizeMatchFormat(format) {
  const normalized = String(format || "BO1").replace(/\s/g, "").toUpperCase();
  return ["BO1", "BO3", "BO5", "BO7"].includes(normalized) ? normalized : "BO1";
}

function isPlayoffStage(stage) {
  return /\b(play[\s-]?ins?|playoffs?|upper bracket|lower bracket|ub|lb|quarter ?finals?|semi ?finals?|grand final)\b/i.test(String(stage || ""));
}

function normalizedEntryName(value) {
  return String(value ?? "").normalize("NFKC").trim().toLowerCase();
}

function matchRosterName(roster, name, lane) {
  const normalized = normalizedEntryName(name);
  if (!normalized) return undefined;
  let matches = roster.filter(member => playerRoles.includes(member.role) && normalizedEntryName(member.name) === normalized);
  if (!matches.length) matches = roster.filter(member => member.aliases?.some(alias => normalizedEntryName(alias) === normalized));
  const laneMatches = matches.filter((member) => canPlayLane(member, lane));
  const candidates = laneMatches.length ? laneMatches : matches;
  const exactMatches = candidates.filter((member) => member.name === String(name).trim());
  return exactMatches.length === 1 ? exactMatches[0] : candidates.length === 1 ? candidates[0] : undefined;
}

function mapDatabaseGame(rawGame, match, index, rosterByTeam) {
  const game = typeof rawGame === "string" ? JSON.parse(rawGame) : rawGame;
  const gameWinner = game.winner === "A" ? match.teamA : game.winner === "B" ? match.teamB : game.winner || "";
  const mapPlayers = (entries, side) => (Array.isArray(entries) ? entries : []).map((player, playerIndex) => {
    const roster = rosterByTeam.get(rosterKey(match.league, game[`club${side}`] || match[`team${side}`])) || [];
    const rosterMember = matchRosterName(roster, player.playerName, player.position || lanes[playerIndex]);
    return {
      playerId: rosterMember?.id || "",
      incomplete: ["kills","deaths","assists","goldEarned","heroDamage","damageTaken"].some(k => player[k] == null),
      player: rosterMember?.name || player.playerName || "Unknown player",
      lane: player.position || lanes[playerIndex],
      hero: player.hero || "—",
      kills: Number(player.kills) || 0,
      deaths: Number(player.deaths) || 0,
      assists: Number(player.assists) || 0,
      gold: Number(player.goldEarned) || 0,
      damage: Number(player.heroDamage) || 0,
      damageTaken: Number(player.damageTaken) || 0,
      multiKills: {
        1: Number(player.singleKills) || 0,
        2: Number(player.doubleKills) || 0,
        3: Number(player.tripleKills) || 0,
        4: Number(player.quadraKills) || 0,
        5: Number(player.pentaKills) || 0,
      },
      mvp: !!player.mvp,
      firstBlood: !!player.firstBlood,
    };
  });
  const objectives = (values = {}) => ({
    Tyrant: Number(values.tyrant) || 0,
    "Shadow Tyrant": Number(values.shadowTyrant) || 0,
    Tempest: Number(values.tempest) || 0,
    Overlord: Number(values.overlord) || 0,
    "Shadow Overlord": Number(values.shadowOverlord) || 0,
    Towers: Number(values.towers) || 0,
  });
  return {
    gameNumber: Number(game.gameNumber) || index + 1,
    winner: gameWinner,
    clubA: game.clubA, clubB: game.clubB,
    scoreA: gameWinner === match.teamA ? 1 : 0,
    scoreB: gameWinner === match.teamB ? 1 : 0,
    duration: game.duration || "—",
    blueSide: game.blueSide || "A",
    bansA: Array.isArray(game.bansA) ? game.bansA : [],
    bansB: Array.isArray(game.bansB) ? game.bansB : [],
    banNotesA: typeof game.banNotesA === "string" ? game.banNotesA : "",
    banNotesB: typeof game.banNotesB === "string" ? game.banNotesB : "",
    objectivesA: objectives(game.objectivesA),
    objectivesB: objectives(game.objectivesB),
    playersA: mapPlayers(game.teamAPlayers, "A"),
    playersB: mapPlayers(game.teamBPlayers, "B"),
  };
}

function mapDatabaseMatch(row, rosterByTeam) {
  const scheduledAt = row.scheduled_at || "";
  const match = {
    scheduledAt,
    league: row.league || "Unassigned tournament",
    teamA: row.team_a || "Team A",
    teamB: row.team_b || "Team B",
    recordedScores: [Number(row.score_a)||0, Number(row.score_b)||0],
    scoreA: Number(row.score_a) || 0,
    scoreB: Number(row.score_b) || 0,
    format: normalizeMatchFormat(row.format),
    ...readStage(row.stage || "Match", row.is_playoff ?? isPlayoffStage(row.stage)),
    date: formatDatabaseDate(scheduledAt),
    dateISO: getGmt7Parts(scheduledAt)?.date || "",
    entryTime: getGmt7Parts(scheduledAt)?.time || "",
    time: formatDatabaseDate(scheduledAt, true),
    streamUrl: row.live_link || "",
    matchNotes: row.match_notes || "",
    status: row.is_finished ? "Completed" : "Scheduled",
    finished: !!row.is_finished,
    globalBanPick: false,
    games: [],
  };
  const games = Array.isArray(row.games) ? row.games : typeof row.games === "string" ? JSON.parse(row.games) : [];
  match.games = games.map((game, index) => mapDatabaseGame(game, match, index, rosterByTeam));
  if (match.games.length) {
    if (!match.finished) match.status = "In progress";
    match.scoreA = match.games.filter((game) => game.winner === match.teamA).length;
    match.scoreB = match.games.filter((game) => game.winner === match.teamB).length;
  }
  const id = `db-match-${row.id}`;
  return [id, match];
}

function mapDatabaseSchedule(row) {
  const scheduledAt = row.scheduled_at || "";
  const stage = row.match_code || "Scheduled match";
  const isPlayoff = row.is_playoff ?? (isPlayoffStage(stage) || /^finals?$/i.test(stage.trim()));
  return {
    scheduledAt,
    league: row.league || "Unassigned tournament",
    teamA: row.team_a || "Team A",
    teamB: row.team_b || "Team B",
    format: normalizeMatchFormat(row.format),
    ...readStage(stage, isPlayoff),
    date: formatDatabaseDate(scheduledAt),
    dateISO: getGmt7Parts(scheduledAt)?.date || "",
    entryTime: getGmt7Parts(scheduledAt)?.time || "",
    time: formatDatabaseDate(scheduledAt, true),
    streamUrl: row.live_link || "",
    matchNotes: row.match_notes || "",
    status: "Scheduled",
    finished: false,
    games: [],
  };
}

function getMatchIdentity(match) {
  const teams = [match.teamA.trim().toLowerCase(), match.teamB.trim().toLowerCase()].sort();
  return `${match.league.trim().toLowerCase()}|${teams.join("|")}|${match.dateISO}|${match.phase}|${match.stage}`;
}

function applyDatabaseRows({ matchRows, scheduleRows, rosterRows, tournamentRows }) {
  const nextRosters = new Map();
  rosterRows.forEach((row) => {
    const tournament = row.league || "Unassigned tournament";
    const team = row.team || "Unassigned team";
    const key = rosterKey(tournament, team);
    const members = nextRosters.get(key) || [];
    const legacySubstitute = row.position === "Substitute";
    const role = normalizeRosterRole(row.position);
    members.push({
      id: String(row.id),
      name: row.name || "Unknown player",
      role,
      secondaryRole: normalizeSecondaryRole(row.secondary_position, role),
      isSubstitute: legacySubstitute || row.is_substitute === true,
      identity: row.real_name || "",
      aliases: Array.isArray(row.previous_names) ? row.previous_names.filter(n => typeof n === "string") : [],
    });
    nextRosters.set(key, members);
  });
  const nextMatches = Object.fromEntries(matchRows.map((row) => mapDatabaseMatch(row, nextRosters)));
  const recordedMatchIdentities = new Set(Object.values(nextMatches).map(getMatchIdentity));
  scheduleRows.filter((row) => !row.is_finished).forEach((row) => {
    const schedule = mapDatabaseSchedule(row);
    if (!recordedMatchIdentities.has(getMatchIdentity(schedule))) {
      nextMatches[`db-schedule-${row.id}`] = schedule;
      recordedMatchIdentities.add(getMatchIdentity(schedule));
    }
  });

  const nextSettings = {};
  tournamentRows.forEach((row) => {
    const data = row.data && typeof row.data === "object" ? row.data : {};
    const name = data.name || row.id;
    const teams = String(data.teamsText || "").split("\n").map((team) => team.trim()).filter(Boolean);
    const participants = teams.map((team) => ({
      team,
      abbreviation: data.teamAbbreviations?.[team] || team.slice(0, 3).toUpperCase(),
      history: data.teamHistories?.[team],
      route: data.teamQualifications?.[team] || "",
      entryPhase: data.teamEntryPhases?.[team] || data.phases?.[0]?.name || "Group Stage",
      groups: data.phaseGroups?.[team] || { "Group Stage": normalizeGroup(data.teamGroups?.[team]) },
      region: data.teamRegions?.[team] || "",
    }));
    nextSettings[name] = {
      id: String(row.id),
      rawData: data,
      phases: data.phases,
      globalBanPick: !!(data.globalBanPick ?? data.fearlessDraft),
      playoffsEnabled: !!data.playoffsEnabled,
      bracketFormat: data.bracketFormat === "single-elimination" ? "single-elimination" : "double-elimination",
      playInEnabled: !!data.playInEnabled || Object.values(nextMatches).some((match) =>
        match.league === name && /\bplay[\s-]?in/i.test(match.stage || "")
      ),
      participants,
    };
  });
  Object.values(nextMatches).forEach((match) => {
    if (!nextSettings[match.league]) {
      nextSettings[match.league] = { globalBanPick: false, playoffsEnabled: false, bracketFormat: "double-elimination", playInEnabled: false, participants: [] };
    }
    if (match.phase === "Playoffs") {
      nextSettings[match.league].playoffsEnabled = true;
      if (/\bplay[\s-]?in/i.test(match.stage || "")) nextSettings[match.league].playInEnabled = true;
    }
    const config = nextSettings[match.league];
    if (!phasesFor(config).some(p => p.name === match.phase)) {
      config.phases = [...phasesFor(config), { name: match.phase, format: "custom" }];
    }
    // Older tournaments can be marked single elimination despite having LB matches.
    if (hasBracketSide(match.stage)) {
      config.splitBrackets ??= new Set();
      config.splitBrackets.add(match.phase);
    }
    const participants = config.participants;
    if (isRelay(phasesFor(config).find(p => p.name === match.phase))) return;
    [match.teamA, match.teamB].forEach((team) => {
      if (team && !participants.some((participant) => participant.team === team)) {
        participants.push({ team, abbreviation: team.slice(0, 3).toUpperCase(), route: "" });
      }
    });
  });
  nextRosters.forEach((_, key) => {
    const separator = key.indexOf("|");
    const league = key.slice(0, separator);
    const team = key.slice(separator + 1);
    if (!nextSettings[league]) nextSettings[league] = { globalBanPick: false, playoffsEnabled: false, bracketFormat: "double-elimination", playInEnabled: false, participants: [] };
    if (!nextSettings[league].participants.some((participant) => participant.team === team)) {
      nextSettings[league].participants.push({ team, abbreviation: team.slice(0, 3).toUpperCase(), route: "" });
    }
  });
  const careers = new Map();
  const byName = new Map();
  for (const [key, members] of nextRosters) {
    const ids = nextSettings[key.split("|")[0]]?.rawData?.playerIds;
    for (const member of members) {
      const id = ids?.[member.id];
      if (!id) continue;
      const nick = normalizedEntryName(member.name);
      if (!byName.has(nick)) byName.set(nick,id);
      else if (byName.get(nick)!==id) byName.set(nick,null);
    }
  }
  const resolveCareer = name => byName.get(normalizedEntryName(name)) || defaultCareer(name);
  for (const [key, members] of nextRosters) {
    const ids = nextSettings[key.split("|")[0]]?.rawData?.playerIds;
    for (const member of members) {
      member.careerId = ids?.[member.id] || resolveCareer(member.aliases[0] || member.name);
      careers.set(member.id, member.careerId);
    }
  }
  for (const match of Object.values(nextMatches)) for (const game of match.games) {
    for (const p of [...game.playersA,...game.playersB]) p.careerId = careers.get(p.playerId) || resolveCareer(p.player);
  }
  return { matches: nextMatches, rosters: nextRosters, settings: nextSettings };
}

async function refreshProductionData(background = false) {
  if (!productionDatabaseAdapter || (background && activeRefresh)) return;
  const request = ++refreshRequest;
  activeRefresh = request;
  try {
    const rows = await productionDatabaseAdapter.load();
    if (request !== activeRefresh || (background && !canRefreshRealtimeData())) return;
    const selectedLeague = appShell.hidden ? undefined : activePage === "matches"
      ? document.querySelector("#league-select")?.value
      : document.querySelector("[data-module-league]")?.value;
    const snapshot = applyDatabaseRows(rows);
    const scrollers = ".module-table-wrap, .bracket-scroll, [data-pair-results]";
    const offsets = background ? [...pageContent.querySelectorAll(scrollers)].map(el => [el.scrollLeft,el.scrollTop]) : [];
    matchDetails = snapshot.matches;
    teamRosters.clear();
    snapshot.rosters.forEach((members, key) => teamRosters.set(key, members));
    tournamentSettings = snapshot.settings;
    teamHistory = buildTeamHistory(tournamentSettings);
    leagueTeams = Object.fromEntries(Object.entries(snapshot.settings).map(([league, config]) => [
      league, config.participants.map((participant) => participant.team)
    ]));
    leagueOptions = Object.keys(tournamentSettings);
    updateAdminControls();
    if (activePage === "compare" && refreshComparison) {
      refreshComparison();
      return;
    }
    if (activePage === "encyclopedia" && pageContent.querySelector("[data-encyclopedia-admin]")?.dataset.encyclopediaAdmin === String(!!productionDatabaseAdapter.canWrite)) return;
    if (activePage === "awards" && (selectedLeague === "all" || leagueOptions.includes(selectedLeague))) {
      renderModulePage("awards", selectedLeague);
      return;
    }
    const keepFilter = leagueOptions.includes(selectedLeague)
      || selectedLeague === (activePage === "matches" ? "All leagues" : "all");
    setPage(activePage, keepFilter ? selectedLeague : undefined);
    if (offsets.length) pageContent.querySelectorAll(scrollers).forEach((el, i) => {
      el.scrollLeft = offsets[i]?.[0] || 0;
      el.scrollTop = offsets[i]?.[1] || 0;
    });
  } finally {
    if (request === activeRefresh) activeRefresh = 0;
  }
}

function editingManagementForm() {
  if (activePage === "tournaments" && pageContent.querySelector(".phase-editor[data-changed]")) return true;
  if (activePage !== "tournaments" && activePage !== "roster") return false;
  if (pageContent.querySelector("form:focus-within, .tournament-heading:focus-within, [data-participant-edit-row]:not([hidden]), .roster-edit-form:not([hidden])")) return true;
  const forms = activePage === "roster" ? ".roster-add-form" : "form";
  return [...pageContent.querySelectorAll(`${forms} :is(input, select)`)].some(field => {
    if (field.type === "checkbox") return field.checked !== field.defaultChecked;
    if (field.tagName === "SELECT") {
      const initial = [...field.options].findIndex(option => option.defaultSelected);
      return field.selectedIndex !== Math.max(0, initial);
    }
    return field.value !== field.defaultValue;
  });
}

function canRefreshRealtimeData() {
  return productionDatabaseAdapter
    && !document.querySelector("#ins-dialog[open]")
    && !addingParticipant
    && !editingManagementForm()
    && !pageContent.querySelector(".encyclopedia-dialog[open], .pair-panel details[open], .event-summary[open]")
    && !document.activeElement?.matches("select")
    && !document.activeElement?.matches("input, textarea")
    && !appShell.hidden
    && document.visibilityState === "visible"
    && modal.hidden
    && adminAccessModal.hidden
    && detailModal.hidden;
}

function startRealtimeRefresh() {
  clearInterval(realtimeRefreshTimer);
  realtimeRefreshTimer = setInterval(() => {
    if (canRefreshRealtimeData()) refreshProductionData(true).catch(() => {});
  }, 15000);
}

function stopRealtimeRefresh() {
  clearInterval(realtimeRefreshTimer);
  realtimeRefreshTimer = undefined;
}

function updateAdminControls() {
  const canEdit = !!productionDatabaseAdapter?.canWrite;

  if (!mobilePage.options.length || mobilePage.dataset.admin !== String(canEdit)) {
    mobilePage.replaceChildren(...navItems.filter(item => !item.hidden)
      .map(item => new Option(item.textContent.trim(), item.dataset.page)));
    mobilePage.dataset.admin = String(canEdit);
    mobilePage.value = parentPage(activePage);
  }
  const addMatchButton = document.querySelector("#add-match-button");
  if (addMatchButton) addMatchButton.hidden = !canEdit;
  const bulk = document.querySelector("#bulk-import");
  if (bulk) bulk.hidden = !canEdit;
  const adminButton = document.querySelector("#admin-toggle-button");
  if (adminButton) {
    adminButton.hidden = accessGate && !accessGate.hidden;
    adminButton.textContent = canEdit ? "Admin ✓" : "Admin";
    adminButton.setAttribute("aria-pressed", String(canEdit));
  }
}

export function configureProduction(adapter) {
  document.title = "HOK Database · Level Up Indonesia";
  productionDatabaseAdapter = adapter;
  document.querySelector("#access-form label[for='access-password']").textContent = "Viewer password";
  document.querySelector("#access-gate .access-panel > p:not(.eyebrow)").textContent = "Enter the viewer password to browse match results, drafts, and team stats.";
  document.querySelector("#access-password").focus();
  document.querySelector("#continue-to-entry").textContent = "Enter results →";
  document.querySelector("#save-match-button").textContent = "Save game results";
  restoreProductionSession();
}

async function restoreProductionSession() {
  try {
    const session = await productionDatabaseAdapter.getSession();
    if (!session) return;
    productionDatabaseAdapter.canWrite = session.isAdmin;
    await refreshProductionData();
    accessGate.hidden = true;
    appShell.hidden = false;
    updateAdminControls();
    startRealtimeRefresh();
  } catch (error) {
    const accessError = document.querySelector("#access-error");
    accessError.textContent = `Could not restore Supabase session: ${error.message}`;
    accessError.hidden = false;
  }
}

function getTournamentPayload(settings = tournamentSettings) {
  return Object.entries(settings).map(([name, config]) => {
    const rawData = { ...(config.rawData || {}) };
    delete rawData.defaultFormat;
    const teamHistories = Object.create(null);
    const abbreviations = {};
    const qualifications = {};
    const groups = {};
    const teamEntryPhases = {}, phaseGroups = {}, teamRegions = {};
    config.participants.forEach((participant) => {
      abbreviations[participant.team] = participant.abbreviation;
      qualifications[participant.team] = participant.route;
      const team = participant.team;
      if (participant.history) teamHistories[team] = participant.history;
      teamEntryPhases[team] = entryFor(config, participant);
      if (participant.groups?.["Group Stage"]) groups[team] = participant.groups["Group Stage"];
      if (participant.groups) phaseGroups[team] = participant.groups;
      if (participant.region) teamRegions[team] = participant.region;
    });
    return {
      ...rawData,
      id: config.id || name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""),
      name,
      fearlessDraft: !!config.globalBanPick,
      playoffsEnabled: !!config.playoffsEnabled,
      bracketFormat: config.bracketFormat || "double-elimination",
      playInEnabled: !!config.playInEnabled,
      teamsText: config.participants.map((participant) => participant.team).join("\n"),
      teamHistories,
      teamAbbreviations: abbreviations,
      teamQualifications: qualifications,
      teamGroups: groups,
      phases: phasesFor(config), teamEntryPhases, phaseGroups, teamRegions,
    };
  });
}

async function persistTournamentChanges(settings = tournamentSettings) {
  if (!productionDatabaseAdapter?.canWrite) throw new Error("Admin database access is required.");
  await productionDatabaseAdapter.saveTournaments(getTournamentPayload(settings));
}

async function finishDatabaseWrite(successMessage) {
  try {
    await refreshProductionData();
    showToast(successMessage);
  } catch (error) {
    showToast(`Saved, but refreshing Supabase failed: ${error.message}`);
  }
}

async function showDatabaseWriteError(scope, error) {
  showToast(`${scope} was not saved: ${error.message}`);
  try {
    await refreshProductionData();
  } catch (refreshError) {
    showToast(`Could not reload Supabase after the failed save: ${refreshError.message}`);
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("show"), 2600);
}

const sections = {
  players: { players: "Players", teams: "Teams", heroes: "Heroes", draft: "Draft analytics" },
  tournaments: { tournaments: "Tournament list", roster: "Roster" }
};
function parentPage(page) {
  return Object.keys(sections).find(key => Object.hasOwn(sections[key],page)) || page;
}
function sectionTabs(page) {
  const tabs = sections[parentPage(page)];
  if (!tabs) return "";
  return `<nav class="section-tabs" aria-label="${page === "tournaments" || page === "roster" ? "Tournaments" : "Statistics"}">
    ${Object.entries(tabs).map(([key,label])=>`<button type="button" data-section="${key}" ${key===page?'aria-current="page"':""}>${label}</button>`).join("")}
  </nav>`;
}
pageContent.addEventListener("click", event => {
  const tab = event.target.closest("[data-section]");
  if (tab && tab.dataset.section !== activePage) setPage(tab.dataset.section, pageContent.querySelector("[data-module-league]")?.value);
});

function setPage(page, league) {
  const label = pageLabels[page];
  if (!label) return;

  bracketObserver.disconnect();
  activePage = page;
  mobilePage.value = parentPage(page);
  if (page !== "compare") refreshComparison = null;
  navItems.forEach((item) => {
    const active = item.dataset.page === parentPage(page);
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  document.title = `${label} · HOK Database`;

  if (page === "matches") {
    pageContent.innerHTML = startingContent;
    bindMatchPage(league);
    return;
  }
  if (page === "tournaments") {
    renderTournamentPage();
    return;
  }
  if (page === "encyclopedia") {
    renderEncyclopedia(pageContent, {
      adapter: productionDatabaseAdapter,
      escape: escapeHTML,
      notify: showToast,
    });
    return;
  }

  renderModulePage(page, league);
}

function getCompletedMatches(league = "all") {
  return Object.values(matchDetails).filter((match) =>
    match.finished && (league === "all" || match.league === league)
  );
}

function getLeagueTeams(league) {
  if (league !== "all") return leagueTeams[league] || [];
  return [...new Set(leagueOptions.flatMap((tournament) => getLeagueTeams(tournament)))];
}

function normalizeGroup(value) {
  const group = String(value ?? "").trim().replace(/^(?:group|grup)(?:\s+|$)/i, "").trim();
  return group.length === 1 ? group.toUpperCase() : group;
}

function getTeamAbbreviation(tournament, team) {
  return tournamentSettings[tournament]?.participants.find((participant) => participant.team === team)?.abbreviation
    || team.split(/\s+/).map((part) => part[0]).join("").slice(0, 5).toUpperCase();
}

function renderModuleLeagueOptions(allLabel = "All leagues") {
  return leagueOptions.map((league) =>
    `<option value="${escapeHTML(league)}">${escapeHTML(league)}</option>`
  ).join("") + `<option value="all">${allLabel}</option>`;
}

function renderModuleHeading(page) {
  const seasons = parentPage(page) === "players" || page === "awards";
  return `<section class="page-heading module-page-heading">
    ${sectionTabs(page)}
    <label class="select-wrap"><span class="sr-only">Filter by ${seasons ? "season" : "league"}</span><select data-module-league>${renderModuleLeagueOptions(seasons ? "All time" : "All leagues")}</select><span class="select-chevron">⌄</span></label>
    <button type="button" class="button button-secondary" data-calendar>Calendar</button>
  </section>`;
}

function statsPlayerKey(player, match, team, allTime) {
  return allTime ? player.careerId || defaultCareer(player.player) : player.playerId || `${match.league}|${team}|${player.player}`;
}

function collectPlayerStats(league, matches = getCompletedMatches(league), allTime = false, role = "") {
  const players = new Map();
  matches.forEach((match) => match.games.forEach((game) => {
    [["A", game.playersA], ["B", game.playersB]].forEach(([side, entries]) => {
      const club = game[`club${side}`] || match[`team${side}`];
      const team = club;
      const time = match.timeMs ?? getScheduleSortTime(match);
      const playedAt = Number.isFinite(time) ? time : -Infinity;
      const teamKills = entries.reduce((sum, teammate) => sum + (teammate.kills || 0), 0);
      const totals = entries.reduce((sum,p) => ({damage:sum.damage+p.damage,gold:sum.gold+p.gold}), {damage:0,gold:0});
      entries.forEach((player) => {
        if (role && player.lane !== role) return;
        const key = statsPlayerKey(player, match, team, allTime);
        const entry = players.get(key) || {
          name: player.player, team, tournament: match.league, lane: player.lane, games: 0, wins: 0,
          club, careerId: player.careerId || defaultCareer(player.player),
          kills: 0, deaths: 0, assists: 0, gold: 0, damage: 0, damageTaken: 0,
          kpSum: 0, kpGames: 0, multiKills: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, mvp: 0, firstBlood: 0
        };
        if (allTime && (entry.lastSeen === undefined || playedAt > entry.lastSeen ||
            (playedAt === entry.lastSeen && game.gameNumber > entry.lastGame))) {
          entry.lastSeen = playedAt;
          entry.lastGame = game.gameNumber;
          entry.club = entry.team = club;
          entry.tournament = match.league;
          entry.name = player.player;
          entry.lane = player.lane;
        }
        advanced(entry, player, totals, minutes(game.duration));
        entry.games += 1;
        entry.wins += Number(game.winner === match[`team${side}`]);
        entry.kills += player.kills || 0;
        entry.deaths += player.deaths || 0;
        entry.assists += player.assists || 0;
        entry.gold += player.gold || 0;
        entry.damage += player.damage || 0;
        entry.damageTaken += player.damageTaken || 0;
        if (teamKills) {
          entry.kpSum += ((player.kills || 0) + (player.assists || 0)) / teamKills;
          entry.kpGames += 1;
        }
        Object.keys(entry.multiKills).forEach((count) => {
          entry.multiKills[count] += player.multiKills?.[count] || 0;
        });
        entry.mvp += player.mvp ? 1 : 0;
        entry.firstBlood += player.firstBlood ? 1 : 0;
        players.set(key, entry);
      });
    });
  }));
  return [...players.entries()].map(([id, player]) => ({
    ...player,
    id,
    kda: player.deaths ? ((player.kills + player.assists) / player.deaths).toFixed(2) : (player.kills + player.assists).toFixed(2),
    kp: player.kpGames ? player.kpSum * 100 / player.kpGames : 0,
  })).sort((a, b) => b.kda - a.kda || b.kills - a.kills);
}

function getStandings(league, phase, phaseMatches) {
  const { name } = phase;
  const config = tournamentSettings[league];
  const eligible = new Set(eligibleTeams(config, name));
  const teams = config.participants.filter(p => eligible.has(p.team)
    && (entryFor(config, p) === name || p.groups?.[name])).map(p => p.team);
  const standings = new Map(teams.map((team) => [team, {
    team, played: 0, wins: 0, losses: 0, gameWins: 0, gameLosses: 0
  }]));
  phaseMatches.forEach((match) => {
    [match.teamA, match.teamB].forEach((team) => {
      if (!standings.has(team)) standings.set(team, { team, played: 0, wins: 0, losses: 0, gameWins: 0, gameLosses: 0 });
    });
    const a = standings.get(match.teamA);
    const b = standings.get(match.teamB);
    if (!match.finished) return;
    a.played += 1; b.played += 1;
    a.gameWins += match.scoreA; a.gameLosses += match.scoreB;
    b.gameWins += match.scoreB; b.gameLosses += match.scoreA;
    if (match.scoreA > match.scoreB) { a.wins += 1; b.losses += 1; }
    else { b.wins += 1; a.losses += 1; }
  });
  return [...standings.values()].map((row) => ({ ...row, gameDiff: row.gameWins - row.gameLosses }))
    .sort((a, b) => b.wins - a.wins || (phase.format === "gsl" ? a.losses - b.losses : 0) || b.gameDiff - a.gameDiff);
}

function renderLeagueCard(tournament, summary, content) {
  return `<section class="content-card league-card">
    <header><h3>${escapeHTML(tournament)}</h3><span>${escapeHTML(summary)}</span></header>
    ${content}
  </section>`;
}

function displayPhase(config, name) {
  const phase = phasesFor(config).find(p => p.name === name);
  if (!phase || !config?.splitBrackets?.has(name) || !isKnockout(phase)) return phase;
  return { ...phase, format: isRelay(phase) ? "relay-double" : "double-elimination" };
}

function renderStandings(league) {
  const leagues = league === "all" ? leagueOptions : [league];
  const choices = new Map();
  for (const name of leagues) {
    for (const phase of phasesFor(tournamentSettings[name])) {
      choices.set(phase.name, { name: phase.name, title: phase.name });
      if (phase.combined) choices.set("]" + phase.name, { name: phase.name, title: phase.name + " · Regional standings", regional: true });
    }
  }
  if (!choices.size) return '<p class="module-footnote">No tournaments found.</p>';
  if (!choices.has(standingsStage)) standingsStage = choices.keys().next().value;
  const selected = choices.get(standingsStage);
  const selector = `<label class="select-wrap"><select data-standings-stage aria-label="Standings phase">${[...choices].map(([key, choice]) =>
    `<option value="${escapeHTML(key)}" ${key === standingsStage ? "selected" : ""}>${escapeHTML(choice.title)}</option>`).join("")}</select><span class="select-chevron">⌄</span></label>`;
  const cards = leagues.map(tournament => {
    const config = tournamentSettings[tournament];
    const phase = displayPhase(config, selected.name);
    if (!phase || (selected.regional && !phase.combined)) return "";
    const matches = Object.entries(matchDetails)
      .filter(([, match]) => match.league === tournament && match.phase === phase.name)
      .map(([id, match]) => ({ ...match, id }));
    let content;
    let summary = formats[phase.format];
    if (isTable(phase)) {
      const standings = getStandings(tournament, phase, matches);
      if (selected.regional) {
        const regions = regionalStandings(standings, config);
        summary = `${regions.length} regions`;
        content = renderStandingsTable(regions, "", "REGION");
      } else {
        summary += ` · ${standings.length} teams`;
        content = renderGroups(config, phase, standings, matches, tournament);
      }
    } else if (isKnockout(phase)) {
      content = renderPlayoffBracket(tournament, phase, matches);
    } else {
      content = renderPhaseMatches(matches);
    }
    if (phase.size && !selected.regional) summary += ` · ${phase.size} slots`;
    if (league === "all") return renderLeagueCard(tournament, summary, content);
    return `<section class="playoff-tournament"><div class="playoff-tournament-heading"><h3>${escapeHTML(tournament)}</h3><span>${escapeHTML(summary)}</span></div>${content}</section>`;
  }).join("");
  return `<section class="${league === "all" ? "league-list" : "content-card module-card"}">
    <div class="section-heading standings-heading"><h2>Standings</h2>${selector}</div>${cards}
  </section>`;
}

function regionalStandings(standings, config) {
  const regions = new Map();
  for (const row of standings) {
    const region = config.participants.find(p => p.team === row.team)?.region || row.team;
    const key = region.toLowerCase();
    if (!regions.has(key)) regions.set(key, { team: region });
    const total = regions.get(key);
    for (const field of ["played", "wins", "losses", "gameWins", "gameLosses", "gameDiff"]) {
      total[field] = (total[field] || 0) + row[field];
    }
  }
  return [...regions.values()].sort((a,b) => b.wins - a.wins || b.gameDiff - a.gameDiff);
}

function renderGroups(config, phase, standings, matches, tournament) {
  const groups = new Map();
  const groupByTeam = new Map(config.participants.map(p => [p.team, p.groups?.[phase.name] || ""]));
  for (const row of standings) {
    const group = groupByTeam.get(row.team) || "";
    const key = group.toLowerCase();
    if (!groups.has(key)) groups.set(key, { group, rows: [] });
    groups.get(key).rows.push(row);
  }
  if (!groups.size) return renderStandingsTable([]);
  return [...groups.values()].sort((a,b) => Number(!a.group) - Number(!b.group)
    || a.group.localeCompare(b.group, undefined, { numeric: true })).map(({group,rows}) => {
    const title = group ? "Group " + group : groups.size > 1 ? "Unassigned" : "";
    const games = matches.filter(m => rows.some(row => row.team === m.teamA));
    return renderStandingsTable(rows, title, "TEAM", tournament) + (phase.format === "gsl" && games.length ? renderPhaseMatches(games) : "");
  }).join("");
}

function renderPhaseMatches(matches) {
  if (!matches.length) return '<p class="bracket-empty">No matches scheduled yet.</p>';
  return `<div class="phase-matches">${matches.sort((a,b) => getScheduleSortTime(a) - getScheduleSortTime(b)).map(match =>
    `<button type="button" class="compare-match-row compare-match-link" data-open-match="${escapeHTML(match.id)}">
      <span>${escapeHTML(match.stage)}</span><strong>${escapeHTML(match.teamA)} ${match.games.length ? match.scoreA + " – " + match.scoreB : "vs"} ${escapeHTML(match.teamB)}</strong>
      <small>${escapeHTML(getMatchLocalDate(match) || "Date TBD")} · ${escapeHTML(match.format)}</small>
    </button>`).join("")}</div>`;
}

function renderStandingsTable(standings, group = "", label = "TEAM", tournament) {
  return `<section class="standings-group">${group ? `<h4>${escapeHTML(group)}</h4>` : ""}
    <div class="module-table-wrap"><table class="module-table"><thead><tr><th>#</th><th>${label}</th><th>MP</th><th>W</th><th>L</th><th>GAME SCORE</th><th>GAME DIFF</th></tr></thead>
      <tbody>${standings.map((row, index) => `<tr><td class="rank-cell">${String(index + 1).padStart(2, "0")}</td><td><strong class="module-team-name">${tournament ? teamLink(tournament,row.team) : escapeHTML(row.team)}</strong></td><td>${row.played}</td><td>${row.wins}</td><td>${row.losses}</td><td>${row.gameWins}-${row.gameLosses}</td><td><strong>${row.gameDiff > 0 ? "+" : ""}${row.gameDiff}</strong></td></tr>`).join("") || '<tr><td colspan="7">No teams registered.</td></tr>'}</tbody>
    </table></div>
  </section>`;
}

function renderPlayoffBracket(tournament, phase, matches) {
  const sections = buildPlayoffBracket(matches, (match) => {
    const instant = getMatchInstant(match);
    if (instant) return instant.getTime();
    const date = match.dateISO || toDateInputValue(match.date);
    return Date.parse(`${date}T23:59:59.999+07:00`);
  });
  const playIn = sections.find(({ id }) => id === "play-in");
  const upper = sections.find(section => section.id === "upper");
  const lower = sections.find(section => section.id === "lower");
  const finals = sections.find(section => section.id === "finals");
  function renderBracketSection({ id, title, rounds }) {
    const heading = id === "upper" && !isDouble(phase) && !lower ? (playIn ? "Main Bracket" : "") : title;
    const hideTitle = id === "finals" || !heading;
    return `<section class="bracket-section bracket-section-${id}">
    ${hideTitle ? "" : `<h4>${heading}</h4>`}<div class="playoff-bracket">${rounds.map(({ title: stage, matches: stageMatches, thirdPlace }) => `<section class="bracket-round${thirdPlace ? " bracket-third" : ""}">
    <header><span>${escapeHTML(stage)}</span><small>${stageMatches.length} ${stageMatches.length === 1 ? "match" : "matches"}</small></header>
    <div class="bracket-round-matches">${stageMatches.map((match) => {
      const completed = match.finished && Number.isInteger(match.scoreA) && Number.isInteger(match.scoreB);
      const winner = completed ? (match.scoreA > match.scoreB ? match.teamA : match.teamB) : "";
      return `<article class="bracket-match" data-open-match="${escapeHTML(match.id)}" tabindex="0" role="button" aria-label="Open ${escapeHTML(match.teamA)} versus ${escapeHTML(match.teamB)} details">
        <div class="bracket-match-meta"><span>${escapeHTML(getMatchLocalDate(match) || "Date TBD")}</span><span>${escapeHTML(match.format || "")}</span></div>
        <div class="bracket-team ${winner === match.teamA ? "bracket-winner" : ""}"><span>${escapeHTML(match.teamA)}</span><strong>${completed ? match.scoreA : "–"}</strong></div>
        <div class="bracket-team ${winner === match.teamB ? "bracket-winner" : ""}"><span>${escapeHTML(match.teamB)}</span><strong>${completed ? match.scoreB : "–"}</strong></div>
      </article>`;
    }).join("")}</div>
  </section>`).join("")}</div></section>`;
  }
  return sections.length ? `<div class="bracket-scroll" tabindex="0" role="region" aria-label="${escapeHTML(tournament)} playoff bracket">
    <div class="bracket-layout">
      <svg class="bracket-lines" aria-hidden="true"></svg>
      ${playIn || upper || lower ? `<div class="bracket-main">
        ${playIn || upper ? `<div class="bracket-track">${playIn ? renderBracketSection(playIn) : ""}${upper ? renderBracketSection(upper) : ""}</div>` : ""}
        ${lower ? renderBracketSection(lower) : ""}
      </div>` : ""}
      ${finals ? renderBracketSection(finals) : ""}
    </div>
  </div>` : '<p class="bracket-empty">No playoff matches have been scheduled yet.</p>';
}


function renderPlayerStats(league) {
  const columns = [
    { key: "name", label: "PLAYER", numeric: false }, { key: "team", label: league === "all" ? "LAST TEAM" : "TEAM", numeric: false },
    { key: "games", label: "GAMES", numeric: true },
    { key: "kda", label: "KDA", numeric: true },
    { key: "kills", label: "K", numeric: true }, { key: "deaths", label: "D", numeric: true }, { key: "assists", label: "A", numeric: true },
    { key: "kp", label: "KP", numeric: true }, { key: "wins", label: "WIN", numeric: true },
    { key: "firstBlood", label: "FB", numeric: true }, { key: "mvp", label: "MVP", numeric: true },
    { key: "damageAverage", label: "AVG HERO DMG", numeric: true }, { key: "damageTakenAverage", label: "AVG DMG TAKEN", numeric: true },
    { key: "goldAverage", label: "AVG GOLD", numeric: true },
    ...[1, 2, 3, 4, 5].map((count) => ({ key: `multi${count}`, label: `${count}K`, numeric: true })),
  ];
  if (advancedMode) columns.splice(3,columns.length, ...[
    ["gpm","GOLD / MINUTE"],["dpm","DAMAGE / MINUTE"],["dtpm","DAMAGE TAKEN / MINUTE"],["damageShare","DAMAGE SHARE %"],["goldShare","GOLD SHARE %"],
    ["efficiency","DAMAGE / GOLD"],["pool","HERO POOL"]
  ].map(([key,label]) => ({key,label,numeric:true})));
  const matches = getRecordedMatches(league);
  const players = collectPlayerStats(league, matches, league === "all", playerRole).filter(p=>p.games>=minGames).map((player) => ({
    ...rates(player),
    ...player,
    teamLabel: getTeamAbbreviation(player.tournament,player.club),
    kda: player.deaths ? (player.kills + player.assists) / player.deaths : Infinity,
    damageAverage: Math.round(player.damage / player.games),
    damageTakenAverage: Math.round(player.damageTaken / player.games),
    goldAverage: Math.round(player.gold / player.games),
    ...Object.fromEntries([1, 2, 3, 4, 5].map((count) => [`multi${count}`, player.multiKills[count]])),
  }));
  const valueFor = (player, key) => key === "team" ? player.teamLabel : player[key];
  const compactColumns = new Set(["team", "kills", "deaths", "assists", "games", "wins", "kp", "firstBlood", "mvp", "multi1", "multi2", "multi3", "multi4", "multi5"]);
  const wideColumns = new Set(["damageAverage", "damageTakenAverage"]);
  const groupedAverages = new Set([...wideColumns, "goldAverage"]);
  const displayValue = (player, key) => {
    const value = valueFor(player, key);
    if (value == null) return "—";
    if (key.endsWith("Share")) return value.toFixed(1)+"%";
    if (key === "efficiency") return value.toFixed(2);
    if (["gpm","dpm","dtpm"].includes(key)) return Math.round(value).toLocaleString("en-US");
    if (key === "kda") return player.deaths
      ? (Math.round((player.kills + player.assists) * 10 / player.deaths) / 10).toFixed(1)
      : "Perfect KDA";
    if (key === "kp") return `${value.toFixed(1)}%`;
    return groupedAverages.has(key) ? value.toLocaleString("en-US") : String(value);
  };
  players.sort((a, b) => {
    const column = columns.find((entry) => entry.key === playerStatsSort.key) || columns[0];
    const valueA = valueFor(a, column.key);
    const valueB = valueFor(b, column.key);
    const comparison = column.numeric
      ? Number(valueA) - Number(valueB)
      : String(valueA).localeCompare(String(valueB), undefined, { numeric: true, sensitivity: "base" });
    return playerStatsSort.direction === "asc" ? comparison : -comparison;
  });
  const sortHeader = (column) => {
    const active = playerStatsSort.key === column.key;
    const direction = active ? playerStatsSort.direction : "none";
    const icon = active ? (direction === "asc" ? "↑" : "↓") : "↕";
    return `<button type="button" class="player-sort-button ${active ? "active" : ""}" data-player-sort="${column.key}" data-numeric="${column.numeric}" aria-label="Sort ${escapeHTML(column.label)} ${direction === "asc" ? "descending" : "ascending"}">${escapeHTML(column.label)} <span>${icon}</span></button>`;
  };
  const columnWidths = columns.map(({ key }) => {
    if (advancedMode && key === "dtpm") return '<col class="advanced-taken">';
    if (key === "team" && league === "all") return '<col class="player-last-team">';
    if (advancedMode && key === "name") return '<col class="advanced-name">';
    if (advancedMode && !compactColumns.has(key)) return "<col>";
    if (key === "name") return "<col>";
    const size = compactColumns.has(key) ? "compact" : wideColumns.has(key) ? "wide" : "standard";
    return `<col class="player-width-${size}">`;
  }).join("");
  const columnClass = ({ key }) => compactColumns.has(key) ? ' class="player-compact-column"' : "";
  const filterRow = columns.map((column) => `<th${columnClass(column)}><input class="player-column-filter" data-player-filter="${column.key}" value="${escapeHTML(playerStatsFilters[column.key] || "")}" placeholder="Filter" aria-label="Filter ${escapeHTML(column.label)}" /></th>`).join("");
  return `<section class="content-card module-card">
    <div class="section-heading player-stats-heading"><div><h2 title="${advancedMode ? "Per minute uses timed games only. Shares use team totals." : "Player stats"}">Player leaderboard</h2><p id="player-filter-count">${players.length} players</p></div><button type="button" class="button button-secondary" id="clear-player-filters">Clear filters</button></div>
    <div class="module-table-wrap"><table class="module-table player-module-table${advancedMode ? " advanced-table" : ""}"><colgroup>${columnWidths}</colgroup><thead><tr>${columns.map((column) => `<th${columnClass(column)}>${sortHeader(column)}</th>`).join("")}</tr><tr class="player-filter-row">${filterRow}</tr></thead>
      <tbody>${players.map((player, index) => `<tr class="player-stat-row">${columns.map(({ key }) => {
        const display = displayValue(player, key);
        const filter = groupedAverages.has(key) || ["gpm","dpm","dtpm"].includes(key) ? display.replaceAll(",","") : display;
        const value = escapeHTML(display);
        const content = key === "name"
          ? `<span class="player-rank">${String(index + 1).padStart(2, "0")}</span><strong class="module-team-name">${profileLink(player.careerId,player.name)}</strong><small class="table-sub">${renderLaneLabel(player.lane)}</small>`
          : key === "team" ? teamLink(player.tournament,player.club,display) : key === "kda" ? `<strong>${value}</strong>` : value;
        return `<td data-filter-value="${escapeHTML(filter.toLowerCase())}" data-filter-column="${key}"${key === "team" ? ` title="${escapeHTML(player.club)}"` : ""}>${content}</td>`;
      }).join("")}</tr>`).join("")}</tbody>
    </table></div>
  </section>`;
}

function getRecordedMatches(league) {
  return Object.entries(matchDetails)
    .filter(([, match]) => (league === "all" || match.league === league) && match.games.length)
    .map(([id, match]) => ({ ...match, id, timeMs: getScheduleSortTime(match),
      games: match.games.filter(game => game.winner === match.teamA || game.winner === match.teamB) }));
}

function renderHeroStats(league) {
  const columns = [
    ["name", "HERO"], ["presence", "PRESENCE"], ["picks", "PICKS"], ["pickRate", "PICK %"],
    ["bans", "BANS"], ["banRate", "BAN %"], ["wins", "WINS"], ["winRate", "WIN %"],
    ["kda", "KDA"], ["kp", "KP"], ["bestOn", "BEST ON"], ["players", "PLAYERS"],
    ["streak", "STREAKS"], ["bigWin", "BIG WIN"], ["bigLoss", "BIG LOSS"],
  ];
  const { games, heroes } = collectHeroStats(getRecordedMatches(league), league === "all" ? teamHistory.find : undefined);
  for (const hero of heroes) {
    if (hero.bestOn) {
      const group = league === "all" && teamHistory.find(hero.bestLeague, hero.bestOn);
      hero.bestTitle = group ? [group.label, group.aliases].filter(Boolean).join(" · ") : hero.bestOn;
      hero.bestOn = getTeamAbbreviation(hero.bestLeague, hero.bestOn);
    }
  }
  const { key, direction } = heroStatsSort;
  heroes.sort((a, b) => {
    if (a[key] === null || b[key] === null) return Number(a[key] === null) - Number(b[key] === null) || a.name.localeCompare(b.name);
    const comparison = typeof a[key] === "string" ? a[key].localeCompare(b[key]) : a[key] - b[key];
    return (direction === "asc" ? comparison : -comparison) || b.picks - a.picks || a.name.localeCompare(b.name);
  });
  const rateColumns = new Set(["pickRate", "banRate", "presence", "winRate", "kp"]);
  return `<section class="content-card module-card">
    <div class="section-heading player-stats-heading"><div><h2>Hero stats</h2><p>${games} ${games === 1 ? "game" : "games"}</p></div>
      <label><span class="sr-only">Find a hero</span><input class="player-column-filter hero-stats-search" id="hero-stats-search" value="${escapeHTML(heroStatsSearch)}" placeholder="Find a hero" type="search" /></label></div>
    <div class="module-table-wrap"><table class="module-table hero-stats-table"><thead><tr>${columns.map(([field, label]) => {
      const active = key === field;
      const icon = active ? (direction === "asc" ? "↑" : "↓") : "↕";
      return `<th scope="col"${active ? ` aria-sort="${direction === "asc" ? "ascending" : "descending"}"` : ""}><button type="button" class="player-sort-button${active ? " active" : ""}" data-hero-sort="${field}">${label} <span aria-hidden="true">${icon}</span></button></th>`;
    }).join("")}</tr></thead>
      <tbody>${heroes.map((hero) => `<tr data-hero-stat="${escapeHTML(hero.name.toLowerCase())}">${columns.map(([field]) => {
        if (field === "name") return `<td><strong class="module-team-name">${escapeHTML(hero.name)}</strong></td>`;
        const value = hero[field];
        if (value === null) return "<td>—</td>";
        if (field === "bestOn") return `<td title="${escapeHTML(hero.bestTitle)}">${escapeHTML(value)} <span class="table-sub">(${hero.record})</span></td>`;
        if (field === "players") return `<td title="${escapeHTML(hero.playerNames)}">${value}</td>`;
        if (["streak", "bigWin", "bigLoss"].includes(field)) {
          const win = field !== "bigLoss" && value > 0;
          return `<td><span class="hero-run ${win ? "win" : "loss"}">${Math.abs(value)}${win ? "W" : "L"}</span></td>`;
        }
        if (field === "kda") return `<td>${Number.isFinite(value) ? (Math.round(value * 10) / 10).toFixed(1) : "Perfect KDA"}</td>`;
        return `<td>${rateColumns.has(field) ? `${value.toFixed(1)}%` : value}</td>`;
      }).join("")}</tr>`).join("")}
      <tr id="hero-stats-empty" hidden><td colspan="${columns.length}">${heroes.length ? "No heroes match the search." : "No game drafts recorded."}</td></tr></tbody>
    </table></div>
  </section>`;
}

function bindHeroStatsControls(league) {
  const search = pageContent.querySelector("#hero-stats-search");
  const rows = [...pageContent.querySelectorAll("[data-hero-stat]")];
  const empty = pageContent.querySelector("#hero-stats-empty");
  const applySearch = () => {
    heroStatsSearch = search.value;
    const query = heroStatsSearch.trim().toLowerCase();
    for (const row of rows) row.hidden = !row.dataset.heroStat.includes(query);
    empty.hidden = rows.some((row) => !row.hidden);
  };
  search.addEventListener("input", applySearch);
  pageContent.querySelectorAll("[data-hero-sort]").forEach((button) => button.addEventListener("click", () => {
    const key = button.dataset.heroSort;
    const direction = heroStatsSort.key === key
      ? (heroStatsSort.direction === "asc" ? "desc" : "asc") : ["name", "bestOn"].includes(key) ? "asc" : "desc";
    heroStatsSort = { key, direction };
    renderModulePage("heroes", league);
    pageContent.querySelector(`[data-hero-sort="${key}"]`)?.focus();
  }));
  applySearch();
}

function bindPlayerStatsControls(league) {
  const applyFilters = () => {
    const filters = [...document.querySelectorAll("[data-player-filter]")].map((input) => {
      const value = input.value.trim().toLowerCase();
      playerStatsFilters[input.dataset.playerFilter] = input.value;
      return { key: input.dataset.playerFilter, value };
    });
    let visible = 0;
    document.querySelectorAll(".player-stat-row").forEach((row) => {
      const matches = filters.every(({ key, value }) => !value || row.querySelector(`[data-filter-column="${key}"]`)?.dataset.filterValue.includes(value));
      row.hidden = !matches;
      if (matches) {
        visible += 1;
        row.querySelector(".player-rank").textContent = String(visible).padStart(2, "0");
      }
    });
    document.querySelector("#player-filter-count").textContent = `${visible} players`;
  };
  document.querySelectorAll("[data-player-filter]").forEach((input) => input.addEventListener("input", applyFilters));
  document.querySelectorAll("[data-player-sort]").forEach((button) => button.addEventListener("click", () => {
    const key = button.dataset.playerSort;
    playerStatsSort = playerStatsSort.key === key
      ? { key, direction: playerStatsSort.direction === "asc" ? "desc" : "asc" }
      : { key, direction: button.dataset.numeric === "true" ? "desc" : "asc" };
    renderModulePage("players", league);
  }));
  document.querySelector("#clear-player-filters")?.addEventListener("click", () => {
    Object.keys(playerStatsFilters).forEach((key) => delete playerStatsFilters[key]);
    playerRole=""; minGames=0;
    renderModulePage("players",league);
  });
  applyFilters();
}

function collectRoster(league) {
  return (league === "all" ? leagueOptions : [league]).flatMap((tournament) =>
    getLeagueTeams(tournament).flatMap((team) => getTeamRoster(tournament, team).map((player) => ({
      ...player, team, tournament, name: player.name, lane: player.role
    })))
  );
}

function rosterDisplayGroup(player) {
  if (!playerRoles.includes(player.lane)) return 2;
  return player.isSubstitute ? 1 : 0;
}

function compareRosterMembers(a, b) {
  return rosterDisplayGroup(a) - rosterDisplayGroup(b)
    || rosterRoles.indexOf(a.lane) - rosterRoles.indexOf(b.lane)
    || a.name.localeCompare(b.name, "en", { numeric: true });
}

function renderRoster(league) {
  const roster = collectRoster(league);
  const tournaments = league === "all" ? leagueOptions : [league];
  const teams = tournaments.flatMap((tournament) => getLeagueTeams(tournament).map((team) => ({ team, tournament })));
  const canEdit = !!productionDatabaseAdapter?.canWrite;
  return `<section class="roster-summary-grid"><article class="roster-summary"><span>TEAMS</span><strong>${teams.length}</strong><small>In selected league</small></article><article class="roster-summary"><span>REGISTERED PLAYERS</span><strong>${roster.length}</strong><small>Players</small></article></section>
    <section class="content-card module-card"><div class="section-heading"><div><h2>Team rosters</h2><p>Roster grouped by tournament and team.</p></div></div>
      <div class="roster-team-grid">${teams.map(({ team, tournament }) => {
        const members = roster.filter((player) => player.team === team && player.tournament === tournament)
          .sort(compareRosterMembers);
        const qualificationRoute = tournamentSettings[tournament]?.participants
          .find((participant) => participant.team === team)?.route || "Route not set";
        const memberRows = members.map((player) => {
          const primaryRole = normalizeRosterRole(player.lane);
          const secondaryRole = normalizeSecondaryRole(player.secondaryRole, primaryRole);
          const secondaryLabel = secondaryRole
            ? `<small class="roster-secondary-role"><b>2ND</b>${renderLaneLabel(secondaryRole, true)}</small>`
            : "";
          const statusBadge = player.isSubstitute ? '<small class="roster-status-sub">SUBS</small>' : "";
          return `<div class="roster-player-row"><span class="roster-role">${renderLaneLabel(primaryRole, true)}${secondaryLabel}</span><strong title="${escapeHTML(player.identity || player.id)}"><span>${profileLink(player.careerId,player.name)}${player.identity ? ` <small>· ${escapeHTML(player.identity)}</small>` : ""}</span>${statusBadge}</strong>${canEdit ? `<button type="button" class="roster-edit-toggle" data-toggle-roster-edit="${escapeHTML(player.id)}" aria-expanded="false">Edit</button><button type="button" class="danger-button" data-remove-roster="${escapeHTML(player.id)}" data-roster-team="${escapeHTML(team)}" data-roster-tournament="${escapeHTML(tournament)}">Remove</button><form class="roster-edit-form" data-edit-roster="${escapeHTML(player.id)}" data-roster-team="${escapeHTML(team)}" data-roster-tournament="${escapeHTML(tournament)}" hidden><label>Nickname<input name="name" required maxlength="40" value="${escapeHTML(player.name)}" /></label><label>Identity note<input name="identity" maxlength="60" value="${escapeHTML(player.identity || "")}" /></label><label>Primary role<select name="role">${renderRoleOptions(primaryRole)}</select></label><label><span>Second role <small>Optional</small></span><select name="secondaryRole">${renderSecondaryRoleOptions(secondaryRole, primaryRole)}</select></label><label>Roster status<select name="status"><option value="starter" ${player.isSubstitute ? "" : "selected"}>Starter</option><option value="substitute" ${player.isSubstitute ? "selected" : ""}>Substitute</option></select></label><button type="submit" class="button button-secondary">Save player</button></form>` : ""}</div>`;
        }).join("");
        const addForm = canEdit ? `<form class="roster-add-form" data-add-roster="${escapeHTML(tournament)}" data-roster-team="${escapeHTML(team)}">
          <label>Nickname<input name="name" required maxlength="40" placeholder="Player nickname" /></label>
          <label>Identity note<input name="identity" maxlength="60" placeholder="Optional distinguisher" /></label>
          <label>Primary role<select name="role">${renderRoleOptions(lanes[0])}</select></label>
          <label><span>Second role <small>Optional</small></span><select name="secondaryRole">${renderSecondaryRoleOptions("", lanes[0])}</select></label>
          <label>Roster status<select name="status"><option value="starter">Starter</option><option value="substitute">Substitute</option></select></label>
          <button type="submit" class="button button-secondary">Add to roster</button>
        </form>` : "";
        return `<article class="roster-team-card"><header><span class="team-monogram">${escapeHTML(getTeamAbbreviation(tournament, team))}</span><div><strong>${teamLink(tournament,team)}</strong><span class="roster-card-meta"><small>${escapeHTML(tournament)} · ${members.length} roster members</small><span class="roster-route">${escapeHTML(qualificationRoute)}</span></span></div></header>
          <div class="roster-player-list">${memberRows || "<p>No roster members registered yet.</p>"}</div>${addForm}</article>`;
      }).join("")}</div>
    </section>`;
}

function comparisonTeamId(league, match, team) {
  return league === "all" ? teamHistory.find(match.league, team)?.id ?? team : team;
}

function getHeadToHead(teamA, teamB, league) {
  if (!teamA || !teamB || teamA === teamB) return [];
  return Object.entries(matchDetails).filter(([, match]) =>
    match.finished
    && (league === "all" || match.league === league)
    && [match.teamA, match.teamB].every(team => {
      const id = comparisonTeamId(league, match, team);
      return id === teamA || id === teamB;
    })
  ).map(([id, match]) => ({
    ...match,
    id,
    winner: comparisonTeamId(league, match, getSeriesWinner(match))
  })).sort((a, b) => (getMatchInstant(b)?.getTime() || 0) - (getMatchInstant(a)?.getTime() || 0));
}

function getGamePlayerId(match, team, player, league) {
  return statsPlayerKey(player, match, team, league === "all");
}

function findGamePlayer(players, playerId, match, team, league) {
  return players.find((player) => getGamePlayerId(match, team, player, league) === playerId);
}

function getSeriesWinner(match) {
  if (match.scoreA === match.scoreB) return "";
  return match.scoreA > match.scoreB ? match.teamA : match.teamB;
}

function summarizePlayerMatchups(games, side) {
  const totals = { games: games.length, wins: 0, kills: 0, deaths: 0, assists: 0, teamKills: 0, pentaKills: 0 };
  const heroes = new Map();
  const series = new Map();
  games.forEach((entry) => {
    const player = side === "A" ? entry.playerA : entry.playerB;
    const teammates = side === "A" ? entry.playerATeammates : entry.playerBTeammates;
    const team = side === "A" ? entry.playerATeam : entry.playerBTeam;
    const won = side === "A" ? entry.playerAWonGame : entry.playerBWonGame;
    totals.wins += won ? 1 : 0;
    totals.kills += player.kills || 0;
    totals.deaths += player.deaths || 0;
    totals.assists += player.assists || 0;
    totals.teamKills += teammates.reduce((sum, teammate) => sum + (teammate.kills || 0), 0);
    totals.pentaKills += player.multiKills?.[5] || 0;
    const hero = player.hero && player.hero !== "—" ? player.hero : "Unknown hero";
    const heroRecord = heroes.get(hero) || { hero, games: 0, wins: 0 };
    heroRecord.games += 1;
    heroRecord.wins += won ? 1 : 0;
    heroes.set(hero, heroRecord);
    if (!series.has(entry.matchId)) series.set(entry.matchId, { match: entry.match, team });
  });
  const average = (value) => totals.games ? (value / totals.games).toFixed(1) : "-";
  const formatWins = (format) => [...series.values()].filter(({ match, team }) =>
    match.format === format && getSeriesWinner(match) === team
  ).length;
  return {
    ...totals,
    kda: totals.games ? (totals.deaths ? ((totals.kills + totals.assists) / totals.deaths).toFixed(2) : (totals.kills + totals.assists).toFixed(2)) : "-",
    killAverage: average(totals.kills),
    deathAverage: average(totals.deaths),
    assistAverage: average(totals.assists),
    kp: totals.games && totals.teamKills ? `${Math.round(((totals.kills + totals.assists) / totals.teamKills) * 100)}%` : "-",
    bo1Wins: formatWins("BO1"),
    bo3Wins: formatWins("BO3"),
    bo5Wins: formatWins("BO5"),
    bo7Wins: formatWins("BO7"),
    heroes: [...heroes.values()].sort((a, b) => b.games - a.games || b.wins - a.wins || a.hero.localeCompare(b.hero)).slice(0, 5),
  };
}

function renderPlayerComparisonRows(rows) {
  return `<div class="player-h2h-stat-list">${rows.map(({ label, left, right }) => `<div class="player-h2h-stat-row"><strong>${escapeHTML(String(left))}</strong><span>${escapeHTML(label)}</span><strong>${escapeHTML(String(right))}</strong></div>`).join("")}</div>`;
}

function renderPlayerHeroes(leftHeroes, rightHeroes) {
  const renderSide = (heroes) => heroes.length
    ? heroes.map((hero, index) => `<div class="player-h2h-hero"><b>${index + 1}</b><span>${escapeHTML(hero.hero)}</span><small>${hero.games} played · ${hero.wins}W</small></div>`).join("")
    : '<div class="player-h2h-empty">-</div>';
  return `<div class="player-h2h-heroes"><div>${renderSide(leftHeroes)}</div><span class="player-h2h-versus">VS</span><div>${renderSide(rightHeroes)}</div></div>`;
}

function renderPlayerHeadToHeadStats(playerA, playerB, games) {
  const left = summarizePlayerMatchups(games, "A");
  const right = summarizePlayerMatchups(games, "B");
  const display = (value) => games.length ? value : "-";
  const sections = [
    { title: "Wins", content: renderPlayerComparisonRows([
      { label: "Games won", left: display(left.wins), right: display(right.wins) },
      { label: "BO1", left: display(left.bo1Wins), right: display(right.bo1Wins) },
      { label: "BO3", left: display(left.bo3Wins), right: display(right.bo3Wins) },
      { label: "BO5", left: display(left.bo5Wins), right: display(right.bo5Wins) },
      { label: "BO7", left: display(left.bo7Wins), right: display(right.bo7Wins) },
    ]) },
    { title: "Heroes played", content: renderPlayerHeroes(left.heroes, right.heroes) },
    { title: "General", content: renderPlayerComparisonRows([
      { label: "KDA", left: left.kda, right: right.kda },
      { label: "Kills*", left: left.killAverage, right: right.killAverage },
      { label: "Deaths*", left: left.deathAverage, right: right.deathAverage },
      { label: "Assists*", left: left.assistAverage, right: right.assistAverage },
      { label: "Kill participation", left: left.kp, right: right.kp },
      { label: "Penta kills", left: display(left.pentaKills), right: display(right.pentaKills) },
    ]) },
    { title: "Records", content: renderPlayerComparisonRows([
      { label: "Total kills", left: display(left.kills), right: display(right.kills) },
      { label: "Total deaths", left: display(left.deaths), right: display(right.deaths) },
      { label: "Total assists", left: display(left.assists), right: display(right.assists) },
    ]) },
  ];
  return `<div class="player-h2h-identity"><div><strong>${profileLink(playerA?.careerId,playerA?.name || "Select player")}</strong><span>${escapeHTML(playerA?.team || "-")}</span></div><b>${games.length ? `${games.length} games` : "-"}</b><div><strong>${profileLink(playerB?.careerId,playerB?.name || "Select player")}</strong><span>${escapeHTML(playerB?.team || "-")}</span></div></div>
    <div class="player-h2h-dashboard">${sections.map((section) => `<section class="player-h2h-section"><h3>${section.title}</h3>${section.content}</section>`).join("")}</div>
    <p class="player-h2h-footnote">* Per-game average from games where both players faced each other.</p>
    <section class="player-h2h-matches"><h3>Head to head matches</h3><div id="player-compare-list">${renderPlayerComparedMatches(games)}</div></section>`;
}

function renderHeadToHead() {
  return `<section class="content-card module-card">
    <div class="section-heading"><div><h2>Head-to-head comparison</h2><p>Compare event results between teams or players.</p></div></div>
    <div class="h2h-mode-switch" role="group" aria-label="Comparison type"><button type="button" data-h2h-mode="teams">Team vs team</button><button type="button" data-h2h-mode="players">Player vs player</button></div>
    <div class="h2h-panel" data-h2h-panel="teams">
      <div class="compare-controls"><label class="field-label">Team A<select id="compare-team-a"></select></label><span>VS</span><label class="field-label">Team B<select id="compare-team-b"></select></label></div>
      <div class="compare-score-card"><div><strong id="compare-name-a"></strong><span id="compare-aliases-a" hidden></span><span>Series wins</span></div><b id="compare-score"></b><div><strong id="compare-name-b"></strong><span id="compare-aliases-b" hidden></span><span>Series wins</span></div></div>
      <div class="compare-match-list" id="compare-match-list"></div>
    </div>
    <div class="h2h-panel" data-h2h-panel="players" hidden>
      <div class="compare-controls"><label class="field-label">Player A<select id="compare-player-a"></select></label><span>VS</span><label class="field-label">Player B<select id="compare-player-b"></select></label></div>
      <div id="player-h2h-content"></div>
    </div>
  </section>`;
}

function getPlayerHeadToHead(playerAId, playerBId, league) {
  if (!playerAId || !playerBId || playerAId === playerBId) return [];
  const games = [];
  Object.entries(matchDetails).filter(([, match]) => match.finished && (league === "all" || match.league === league)).forEach(([matchId, match]) => match.games.forEach((game) => {
    const playerA = findGamePlayer(game.playersA, playerAId, match, match.teamA, league);
    const playerB = findGamePlayer(game.playersB, playerBId, match, match.teamB, league);
    if (playerA && playerB) {
      games.push({ matchId, match, game, playerA, playerB, playerATeam: match.teamA, playerBTeam: match.teamB, playerATeammates: game.playersA, playerBTeammates: game.playersB,
        playerAWonGame: game.winner === match.teamA, playerBWonGame: game.winner === match.teamB });
      return;
    }
    const reverseA = findGamePlayer(game.playersB, playerAId, match, match.teamB, league);
    const reverseB = findGamePlayer(game.playersA, playerBId, match, match.teamA, league);
    if (reverseA && reverseB) {
      games.push({ matchId, match, game, playerA: reverseA, playerB: reverseB, playerATeam: match.teamB, playerBTeam: match.teamA, playerATeammates: game.playersB, playerBTeammates: game.playersA,
        playerAWonGame: game.winner === match.teamB, playerBWonGame: game.winner === match.teamA });
    }
  }));
  return games.sort((a, b) => (getMatchInstant(b.match)?.getTime() || 0) - (getMatchInstant(a.match)?.getTime() || 0) || a.game.gameNumber - b.game.gameNumber);
}

function renderPlayerComparedMatches(games) {
  const grouped = new Map();
  games.forEach((entry) => {
    const group = grouped.get(entry.matchId) || { ...entry, games: [] };
    group.games.push(entry);
    grouped.set(entry.matchId, group);
  });
  return grouped.size ? [...grouped.values()].map(({ matchId, match, playerATeam, playerBTeam, games: matchupGames }) => {
    const left = matchupGames.reduce((totals, entry) => ({ kills: totals.kills + entry.playerA.kills, deaths: totals.deaths + entry.playerA.deaths, assists: totals.assists + entry.playerA.assists }), { kills: 0, deaths: 0, assists: 0 });
    const right = matchupGames.reduce((totals, entry) => ({ kills: totals.kills + entry.playerB.kills, deaths: totals.deaths + entry.playerB.deaths, assists: totals.assists + entry.playerB.assists }), { kills: 0, deaths: 0, assists: 0 });
    const scoreA = match.teamA === playerATeam ? match.scoreA : match.scoreB;
    const scoreB = match.teamA === playerBTeam ? match.scoreA : match.scoreB;
    return `<div class="compare-match-row compare-match-link" data-open-match="${escapeHTML(matchId)}" tabindex="0" role="button" aria-label="Open match details"><span>${escapeHTML(match.league)} · ${escapeHTML(match.stage)}</span><strong>${escapeHTML(playerATeam)} ${scoreA} : ${scoreB} ${escapeHTML(playerBTeam)}</strong><small>${escapeHTML(getMatchLocalDate(match) || "Date unavailable")} · Player K/D/A ${left.kills}/${left.deaths}/${left.assists} vs ${right.kills}/${right.deaths}/${right.assists}</small></div>`;
  }).join("") : '<p class="player-h2h-no-matches">-</p>';
}

function renderComparedMatches(matches) {
  return matches.length ? matches.map((match) => `<div class="compare-match-row compare-match-link" data-open-match="${escapeHTML(match.id)}" tabindex="0" role="button" aria-label="Open ${escapeHTML(match.teamA)} versus ${escapeHTML(match.teamB)} details"><span>${escapeHTML(match.league)}</span><strong>${escapeHTML(match.teamA)} ${match.scoreA} : ${match.scoreB} ${escapeHTML(match.teamB)}</strong><small>${escapeHTML(match.stage)} · ${escapeHTML(getMatchLocalDate(match))}</small></div>`).join("")
    : `<p class="module-footnote">No direct recorded match between these teams in this league yet.</p>`;
}

let milestoneFilter = "all";
let milestonePage = 1;
let achievementPlayer = "";

function personalAwards(matches) {
  const games = matches.flatMap(match => match.games.flatMap(game =>
    ["A", "B"].flatMap(side => game["players" + side].map(player => ({
      player, match, game, opponent: side === "A" ? match.teamB : match.teamA,
      kda: player.deaths ? (player.kills + player.assists) / player.deaths : Infinity,
    })))));
  return [["★", "Most kills", "kills"], ["✦", "Most assists", "assists"], ["◎", "Best KDA", "kda"], ["◆", "Most gold", "gold"]].map(([icon, title, stat]) => {
    const score = entry => stat === "kda" ? entry.kda : entry.player[stat];
    const best = games.reduce((a, b) => score(b) > score(a) || (score(b) === score(a) &&
      b.player.kills + b.player.assists > a.player.kills + a.player.assists) ? b : a);
    const value = stat === "kda" ? (best.kda === Infinity ? "Perfect" : best.kda.toFixed(2)) : score(best).toLocaleString("en-US");
    return [icon, title, best.player.hero, value,
      `vs ${shortTeam(best.match.league,best.opponent)} · Game ${best.game.gameNumber} · ${getMatchLocalDate(best.match) || "Date TBD"}`, best.match.id];
  });
}

function shortTeam(league,team) {
  return team.length > 14 ? getTeamAbbreviation(league,team) : team;
}

function shortSeason(league) {
  return league.replace(/^Honor of Kings (World Cup|International Championship|Nation Clash|Invitational Season) /,
    (_,series) => ({"World Cup":"KWC","International Championship":"KIC","Nation Clash":"KNC","Invitational Season":"KIS"})[series]+" ");
}

function leagueAwards(league, players) {
  const playerTeam = p => shortTeam(p.tournament,p.club);
  const records = new Map();
  for (const match of getCompletedMatches(league)) {
    if (match.scoreA === match.scoreB) continue;
    for (const team of [match.teamA, match.teamB]) {
      const group = league === "all" ? teamHistory.find(match.league, team) : undefined;
      const id = group?.id || team;
      const record = records.get(id) || { team: shortTeam(group?.primary.league || match.league, group?.primary.team || team), wins: 0, losses: 0 };
      const winner = match.scoreA > match.scoreB ? match.teamA : match.teamB;
      record[team === winner ? "wins" : "losses"]++;
      records.set(id, record);
    }
  }
  const series = [...records.values()].sort((a,b) => b.wins - a.wins || a.losses - b.losses)[0];
  const top = [...players].sort((a,b) => (b.deaths ? +b.kda : Infinity) - (a.deaths ? +a.kda : Infinity) || b.games - a.games)[0];
  function playerAward(icon, title, key) {
    const leader = players.filter(p => p[key]).sort((a,b) => b[key] - a[key] || a.games - b.games)[0];
    return [icon, title, leader?.name, leader?.[key], leader && `${playerTeam(leader)} · ${leader.games} games`];
  }
  return [
    playerAward("★", "MVP leader", "mvp"),
    ["♛", "Series leader", series?.team, series && `${series.wins}–${series.losses}`, series && `${(100 * series.wins / (series.wins + series.losses)).toFixed(1)}% series win rate`],
    ["◎", "Top KDA", top?.name, top?.deaths ? top.kda : "Perfect", top && `${playerTeam(top)} · ${top.kills} / ${top.deaths} / ${top.assists}`],
    playerAward("⚑", "First blood", "firstBlood"),
  ];
}

function renderAchievements(league) {
  const allTime = league === "all";
  const matches = getRecordedMatches(league);
  const players = collectPlayerStats(league, matches, allTime).filter(p => p.name && p.name !== "Unknown player");
  const selected = players.find(p => p.id === achievementPlayer);
  if (!selected) achievementPlayer = "";
  const scoped = !selected ? matches : matches.map(match => ({
    ...match, games: match.games.map(game => ({
      ...game,
      playersA: game.playersA.filter(p => statsPlayerKey(p, match, match.teamA, allTime) === selected.id),
      playersB: game.playersB.filter(p => statsPlayerKey(p, match, match.teamB, allTime) === selected.id),
    })),
  }));
  const awards = selected ? personalAwards(scoped) : leagueAwards(league, players);
  const include = selected ? p => (allTime ? p.careerId : p.playerId) === selected.id : undefined;
  for (const record of records(seasonRows(league), include)) {
    if (awards.some(([, title]) => title === record.title)) continue;
    if (!record.row) {
      awards.push(["◆",record.title,record.name,record.label.toLocaleString("en-US"),league === "all" ? "All time" : shortSeason(league)]);
      continue;
    }
    const {match, game} = record.row;
    const name = /^(Fastest|Longest) game$/.test(record.title) ? getTeamAbbreviation(match.league,match.teamA)+" vs "+getTeamAbbreviation(match.league,match.teamB) : record.name;
    awards.push(["◆",record.title,name,record.label.toLocaleString("en-US"),
      [shortSeason(match.league), getMatchLocalDate(match), "G"+game.gameNumber].join(" · "),match.id,game.gameNumber]);
  }
  const events = collectMilestones(scoped, allTime).filter(e => milestoneFilter === "all" || e.stat === milestoneFilter);
  const size = 10;
  const pages = Math.ceil(events.length / size);
  milestonePage = Math.min(milestonePage, pages || 1);
  const rows = events.slice((milestonePage - 1) * size, milestonePage * size);
  return `<div class="achievement-controls">
    <label class="select-wrap"><select data-achievement-player aria-label="Filter achievements by player">
      <option value="">All players</option>
      ${players.sort((a,b) => a.name.localeCompare(b.name)).map(p => `<option value="${escapeHTML(p.id)}" ${p === selected ? "selected" : ""}>${escapeHTML(p.name)}</option>`).join("")}
    </select><span class="select-chevron">⌄</span></label>
    ${selected ? `<strong>${profileLink(selected.careerId,selected.name)} · Personal bests · ${selected.games} games · ${selected.wins} wins · ${selected.mvp} MVP · ${selected.firstBlood} first bloods</strong>` : ""}
    </div>
    <section class="achievement-grid" aria-label="Leaders and Records">${awards.map(([icon, title, name, value, detail, matchId, game], index) =>
    `<article class="achievement-card">${matchId ? `<button class="personal-match" data-ins-match="${escapeHTML(matchId)}" data-game="${escapeHTML(game)}" aria-label="Open ${title} match"></button>` : ""}<span aria-hidden="true" class="achievement-icon achievement-icon-${index%4}">${icon}</span>
      <small>${title}</small><b>${name ? escapeHTML(value) : "—"}</b>
      <strong>${escapeHTML(name || "No record yet")}</strong><p>${escapeHTML(detail || "")}</p></article>`).join("")}</section>
    <section class="content-card module-card">
      <div class="section-heading milestone-heading"><h2>Milestone board</h2>
        <div class="milestone-filters">${Object.entries({all: {label: "All"}, ...milestones}).map(([key, item]) =>
          `<button class="result-page-button" data-milestone-filter="${key}" aria-pressed="${key === milestoneFilter}">${item.label}</button>`).join("")}</div>
      </div>
      <div class="milestone-list">${rows.map(({match, team, opponent, game, stat, name, target}) =>
        `<button class="milestone-row" data-open-match="${escapeHTML(match.id)}">
          <time>${escapeHTML(getMatchLocalDate(match))}</time>
          <span><strong>${escapeHTML(name)}</strong> has reached <b>${target.toLocaleString("en-US")} ${milestones[stat].label}</b></span>
          <span>${escapeHTML(team)} vs ${escapeHTML(opponent)}<small>${escapeHTML(match.league)} · ${escapeHTML(match.stage)}</small></span>
          <strong>Game ${game}</strong><span aria-hidden="true">↗</span>
        </button>`).join("") || '<p class="module-footnote">No milestones reached yet.</p>'}</div>
      ${pages > 1 ? `<nav class="result-pagination" aria-label="Milestone pages">${getResultPageButtons(pages, milestonePage).map(page => page
        ? `<button class="result-page-button" data-milestone-page="${page}" ${page === milestonePage ? 'aria-current="page"' : ""}>${page}</button>`
        : '<span aria-hidden="true">…</span>').join("")}</nav>` : ""}
    </section>`;
}

function renderModulePage(page, league = getHighlightedLeague() ?? "all") {
  if (page === "compare" && !leagueOptions.includes(league)) league = "all";
  pageContent.innerHTML = `${renderModuleHeading(page)}${insightTools(page)}
    <div class="module-content" id="module-content">${renderModuleContent(page, league)}</div>
    <footer class="page-footer"><span>© 2026 Level Up Indonesia</span></footer>`;
  pageContent.querySelector("[data-module-league]").value = league;
  pageContent.querySelector("[data-module-league]").addEventListener("change", (event) => {
    if (page === "awards") milestonePage = 1;
    if (page === "standings") standingsStage = "";
    renderModulePage(page, event.target.value);
  });
  pageContent.querySelector("[data-standings-stage]")?.addEventListener("change", (event) => {
    standingsStage = event.target.value;
    renderModulePage(page, pageContent.querySelector("[data-module-league]").value);
  });
  bindInsights(page,league);
  if (page==="draft" && pairMode) bindPairs(pageContent,seasonRows(league),draftTeam,escapeHTML);
  if (page === "teams") bindTeamStats(pageContent,()=>renderModulePage(page,league));
  if (page === "roster") bindRosterManagement();
  if (page === "players") bindPlayerStatsControls(league);
  if (page === "heroes") bindHeroStatsControls(league);
  if (page === "awards") {
    pageContent.querySelector("[data-achievement-player]").addEventListener("change", event => {
      achievementPlayer = event.target.value;
      milestonePage = 1;
      renderModulePage(page, league);
    });
    pageContent.querySelector("#module-content").addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      const { openMatch, milestoneFilter: filter, milestonePage: pageNumber } = button.dataset;
      if (openMatch) return openMatchDetails(openMatch);
      if (!filter && !pageNumber) return;
      if (filter) milestoneFilter = filter;
      milestonePage = Number(pageNumber) || 1;
      renderModulePage("awards", league);
      pageContent.querySelector(filter ? '[data-milestone-filter][aria-pressed="true"]' : '[data-milestone-page][aria-current="page"]')?.focus({ preventScroll: true });
    });
  }
  if (page === "standings") {
    bracketObserver.disconnect();
    pageContent.querySelectorAll(".bracket-layout").forEach(layout => bracketObserver.observe(layout));
    pageContent.querySelectorAll("[data-open-match]").forEach((card) => {
      const open = () => openMatchDetails(card.dataset.openMatch);
      card.addEventListener("click", open);
      card.addEventListener("keydown", (event) => {
        if (card.tagName !== "BUTTON" && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          open();
        }
      });
    });
  }
  if (page === "compare") {
    refreshComparison = bindCompareControls(league);
  }
}

function renderModuleContent(page, league) {
  if (page === "standings") return renderStandings(league);
  if (page === "players") return renderPlayerStats(league);
  if (page === "heroes") return renderHeroStats(league);
  if (page === "draft") {
    const rows=seasonRows(league);
    if (!rows.some(r=>r.team===draftTeam)) draftTeam="";
    return pairMode ? pairPanel(rows,draftTeam,draftHero,escapeHTML,pairMode) : insights.draft(rows,draftTeam,draftHero,leagueOptions);
  }
  if (page === "teams") return teamStatsView(seasonRows(league), (match,team)=>comparisonTeamId(league,match,team), teamLink, escapeHTML);
  if (page === "roster") return renderRoster(league);
  if (page === "compare") return renderHeadToHead();
  return renderAchievements(league);
}

function getHighlightedLeague() {
  return leagueOptions.find(name => String(tournamentSettings[name].id || name) === highlightedTournament);
}

function highlightTournament(id) {
  highlightedTournament = id;
  milestonePage = 1;
  achievementPlayer = "";
  Object.keys(playerStatsFilters).forEach(key => delete playerStatsFilters[key]);
  standingsStage = "";
  try { localStorage.setItem(tournamentHighlightKey, id); } catch { /* Keep this session's selection. */ }
}

function participantPlacement(form, previous = {}) {
  const entryPhase = form.elements.namedItem("entryPhase").value;
  const groups = Object.fromEntries([...form.querySelectorAll("[data-group-phase]:not([hidden])")]
    .map(label => [label.dataset.groupPhase, normalizeGroup(label.querySelector("input").value)])
    .filter(([,group]) => group));
  const region = form.elements.namedItem("region")?.value.trim() ?? previous.region ?? "";
  return { entryPhase, groups, region };
}

function usesParticipant(match, participant, config) {
  const phase = phasesFor(config).find(p => p.name === match.phase);
  if (!isRelay(phase)) return [match.teamA, match.teamB].includes(participant.team);
  return match.games.some(g => [g.clubA, g.clubB].includes(participant.team))
    || [match.teamA, match.teamB].includes(participant.region || participant.team);
}

function linkedTeamField(league, participant) {
  const history = participant?.history;
  const options = [...teamHistory.groups.values()]
    .filter(group => group.id === history?.id ? !history.separate
      : !group.members.some(m => m.league === league))
    .sort((a, b) => a.label.localeCompare(b.label))
    .map(group => {
      const current = group.id === history?.id;
      const { team, league: season, participant: primary } = group.primary;
      const label = primary === participant ? "Primary · " + (group.aliases || team) : `${team} (${primary.abbreviation}) · ${season}`;
      return `<option value="${escapeHTML(group.id)}" ${current ? "selected" : ""}>${escapeHTML(label)}</option>`;
    }).join("");
  return `<label class="linked-team-field">Linked Team<select name="linkedTeam">
    <option value="">Auto — Same team name</option>
    <option value="separate" ${history?.separate ? "selected" : ""}>Separate team</option>
    ${options}</select></label>`;
}

function renderLinkedTeams(tournament, participant) {
  const group = teamHistory.find(tournament, participant.team);
  const linked = group?.members.filter(m => m.participant !== participant);
  if (!linked?.length) return "";
  return `<details class="participant-links">
    <summary>Linked (${linked.length})</summary>
    <ul>${linked.map(({ team, league }) =>
      `<li>${team === participant.team ? "" : escapeHTML(team) + " &middot; "}${escapeHTML(league)}</li>`
    ).join("")}</ul>
  </details>`;
}

function renderTournamentPage() {
  const header = `<section class="page-heading module-page-heading">${sectionTabs("tournaments")}
    <button type="button" class="button button-secondary" data-calendar>Calendar</button>`;
  if (!productionDatabaseAdapter?.canWrite) {
    pageContent.innerHTML = `${header}</section><div class="module-content tournament-list">${leagueOptions.map(name=>{
      const config = tournamentSettings[name];
      const calendar = config.rawData?.calendar;
      return `<details class="content-card event-summary"><summary>${escapeHTML(name)}
        <small>${calendar ? escapeHTML(calendar.start+" – "+calendar.end)+" · " : ""}${config.participants.length} participants</small></summary>
        <p>${escapeHTML(phasesFor(config).map(p=>p.name).join(" → "))}</p>
        ${config.participants.map(p=>teamLink(name,p.team)).join(" · ")}</details>`;
    }).join("") || "No tournaments yet."}</div><footer class="page-footer">© 2026 Level Up Indonesia</footer>`;
    return;
  }
  const report = productionDatabaseAdapter?.canWrite
    ? insights.auditView(Object.entries(matchDetails).map(([id,m])=>({...m,id})), tournamentSettings)
    : "";
  const tournamentCards = leagueOptions.map((tournament, index) => {
    const config = tournamentSettings[tournament];
    const id = escapeHTML(config.id || tournament);
    const teamRows = (config?.participants || []).map((participant) => {
      const usedByMatch = Object.values(matchDetails).some((match) =>
        match.league === tournament && usesParticipant(match, participant, config)
      );
      const hasRoster = getTeamRoster(tournament, participant.team).length > 0;
      const cannotRemove = usedByMatch || hasRoster;
      return `<tr><td><strong>${escapeHTML(participant.team)}</strong>${renderLinkedTeams(tournament, participant)}</td><td>${escapeHTML(participant.abbreviation)}</td><td>${escapeHTML(participant.route)}</td><td>${escapeHTML(entryFor(config, participant))}<small class="participant-groups">${escapeHTML([participant.region, ...Object.entries(participant.groups || {}).filter(([,g]) => g).map(([name,g]) => name + " · " + g)].filter(Boolean).join(" / "))}</small></td><td>${usedByMatch ? "Match history" : hasRoster ? "Roster registered" : "No history"}</td><td><button type="button" class="participant-edit-toggle" data-toggle-participant="${escapeHTML(participant.team)}" aria-expanded="false">Edit</button><button type="button" class="danger-button" data-remove-participant="${escapeHTML(participant.team)}" data-tournament="${escapeHTML(tournament)}" ${cannotRemove ? `disabled title="${usedByMatch ? "This team has match history" : "Remove the team's roster first"}."` : ""}>Remove</button></td></tr><tr class="participant-edit-row" data-participant-edit-row="${escapeHTML(participant.team)}" hidden><td colspan="6"><form class="participant-edit-form" data-edit-participant="${escapeHTML(participant.team)}" data-tournament="${escapeHTML(tournament)}"><label>Team name<input name="team" required maxlength="60" value="${escapeHTML(participant.team)}" /></label><label>ABBR<input name="abbreviation" maxlength="10" placeholder="Auto" value="${escapeHTML(participant.abbreviation)}" /></label><label>Qualification route<select name="route">${qualificationRoutes.map((route) => `<option ${participant.route === route ? "selected" : ""}>${escapeHTML(route)}</option>`).join("")}</select></label><span data-linked-team-field></span>${participantFields(config, participant, escapeHTML)}<button type="submit" class="button button-secondary">Save team</button><button type="button" class="participant-edit-cancel" data-cancel-participant="${escapeHTML(participant.team)}">Cancel</button></form></td></tr>`;
    }).join("");
    const fields = `<form class="tournament-edit-form" data-edit-tournament="${escapeHTML(tournament)}">
          <label>Tournament name<input name="name" required maxlength="80" value="${escapeHTML(tournament)}" /></label>
          <label class="checkbox-field"><input name="globalBanPick" type="checkbox" ${config.globalBanPick ? "checked" : ""} /> Global Ban & Pick</label>
          ${calendarFields(config.rawData?.calendar, escapeHTML)}
          ${phaseEditor(config, escapeHTML)}
          <button type="submit" class="button button-secondary">Save tournament</button>
          <button type="button" class="danger-button" data-delete-tournament="${escapeHTML(tournament)}" ${Object.values(matchDetails).some((match) => match.league === tournament) || [...teamRosters.keys()].some((key) => key.startsWith(`${tournament}|`) && teamRosters.get(key).length) ? "disabled title=\"Remove roster and match history before deleting this tournament.\"" : ""}>Delete tournament</button>
        </form>
        <form class="participant-add-form" data-add-participant="${escapeHTML(tournament)}">
          <label>Participating team<input name="team" required maxlength="60" placeholder="Team name" /></label>
          <label>Team abbreviation<input name="abbreviation" maxlength="10" placeholder="Auto" /></label>
          <label>Qualification route<select name="route">${qualificationRoutes.map((route) => `<option>${escapeHTML(route)}</option>`).join("")}</select></label>
          ${linkedTeamField(tournament)}
          ${participantFields(config, {}, escapeHTML)}
          <button type="submit" class="button button-primary">Add participant</button>
        </form>`;
    const playoffDescription = phasesFor(config).map(p => p.name).join(" → ");
    return `<article class="content-card tournament-card" data-tournament-id="${id}">
      <header class="tournament-heading">
        <button type="button" class="tournament-star" aria-label="Highlight ${escapeHTML(tournament)}" title="Highlight tournament">★</button>
        <h2><button type="button" class="tournament-toggle" aria-controls="tournament-panel-${index}">
          <span>${escapeHTML(tournament)}<small>${config.rawData?.calendar ? escapeHTML(config.rawData.calendar.start+" – "+config.rawData.calendar.end)+" · " : ""}${escapeHTML(playoffDescription)} · ${config.globalBanPick ? "Global Ban & Pick" : "Standard draft"} · ${config.participants.length} participants</small></span>
          <span class="tournament-chevron" aria-hidden="true"></span>
        </button></h2>
      </header>
      <div id="tournament-panel-${index}" hidden>
      ${fields}
      <div class="module-table-wrap"><table class="module-table participant-table"><thead><tr><th>TEAM</th><th>ABBR</th><th>QUALIFICATION ROUTE</th><th>ENTRY PHASE / GROUP</th><th>HISTORY</th><th></th></tr></thead><tbody>${teamRows || '<tr><td colspan="6">No participants added yet.</td></tr>'}</tbody></table></div>
      </div>
    </article>`;
  }).join("");
  const createForm = `<form id="create-tournament-form" class="tournament-create-form">
        <label>Tournament name<input name="name" required maxlength="80" placeholder="e.g. HOK Spring Cup" /></label>
        <label class="checkbox-field"><input name="globalBanPick" type="checkbox" /> Global Ban & Pick</label>
        ${calendarFields(null, escapeHTML)}
        ${phaseEditor({ playoffsEnabled: true }, escapeHTML)}
        <button type="submit" class="button button-primary">Create tournament</button>
      </form>`;
  pageContent.innerHTML = `${header}
    ${report ? '<button type="button" class="button button-secondary" data-audit>Data audit</button>' : ""}
    <button type="button" class="button button-primary" data-create-toggle aria-controls="create-panel" aria-expanded="false">+ Add tournament</button></section>
    <section class="content-card module-card" id="create-panel" hidden>${createForm}</section>
    <div class="module-content tournament-list">${tournamentCards}</div>
    <footer class="page-footer"><span>© 2026 Level Up Indonesia</span></footer>`;
  pageContent.querySelector("[data-create-toggle]").onclick = event => {
    const panel = pageContent.querySelector("#create-panel");
    panel.hidden = !panel.hidden;
    event.currentTarget.setAttribute("aria-expanded",String(!panel.hidden));
    event.currentTarget.textContent = panel.hidden ? "+ Add tournament" : "Close form";
    if (!panel.hidden) panel.querySelector("input").focus();
  };
  pageContent.querySelector("[data-audit]")?.addEventListener("click", () => {
    if (productionDatabaseAdapter?.canWrite) openInsights("Data audit", report);
  });
  pageContent.querySelectorAll(".phase-editor").forEach(editor => bindPhaseEditor(editor, escapeHTML));
  pageContent.querySelectorAll("select[name=entryPhase]").forEach(select => {
    syncParticipantGroups(select);
    select.addEventListener("change", () => syncParticipantGroups(select));
  });
  bindTournamentControls();
}

function bindTeamAbbreviation(form) {
  const team = form.elements.namedItem("team");
  const abbr = form.elements.namedItem("abbreviation");
  let manual = !!abbr.defaultValue;
  abbr.title = "Clear this field to restore the automatic abbreviation.";
  function suggest() {
    if (manual) return;
    const linked = form.elements.namedItem("linkedTeam")?.value;
    abbr.value = suggestAbbreviation(tournamentSettings, team.value, linked);
  }
  team.addEventListener("input", suggest);
  form.addEventListener("change", event => {
    if (event.target.name === "linkedTeam") suggest();
  });
  abbr.addEventListener("input", () => { manual = !!abbr.value.trim(); });
  abbr.addEventListener("blur", suggest);
  form.addEventListener("reset", () => { manual = !!abbr.defaultValue; });
  form.addEventListener("submit", suggest);
}

function bindTournamentControls() {
  const list = pageContent.querySelector(".tournament-list");
  list.querySelectorAll("[data-add-participant], [data-edit-participant]").forEach(bindTeamAbbreviation);
  const cards = [...list.querySelectorAll(".tournament-card")];
  function updateCards() {
    for (const card of cards) {
      const id = card.dataset.tournamentId;
      const expanded = id === openTournament;
      const pinned = id === highlightedTournament;
      const toggle = card.querySelector(".tournament-toggle");
      toggle.setAttribute("aria-expanded", String(expanded));
      card.querySelector("#" + toggle.getAttribute("aria-controls")).hidden = !expanded;
      card.classList.toggle("is-open", expanded);
      const star = card.querySelector(".tournament-star");
      star.setAttribute("aria-pressed", String(pinned));
      star.title = pinned ? "Remove highlight" : "Highlight tournament";
      if (pinned && card !== list.firstElementChild) list.prepend(card);
    }
  }
  updateCards();
  list.addEventListener("click", event => {
    const button = event.target.closest(".tournament-heading button");
    if (!button) return;
    const card = button.closest(".tournament-card");
    const id = card.dataset.tournamentId;
    if (button.classList.contains("tournament-star")) {
      highlightTournament(id === highlightedTournament ? "" : id);
      list.append(...cards);
      if (highlightedTournament) openTournament = id;
    } else {
      openTournament = openTournament === id ? "" : id;
    }
    updateCards();
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "nearest" });
  });
  document.querySelector("#create-tournament-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.elements.namedItem("name").value.trim();
    if (leagueOptions.some((entry) => entry.toLowerCase() === name.toLowerCase())) {
      showToast("A tournament with that name already exists.");
      return;
    }
    const calendar = readCalendar(form, showToast);
    if (calendar === false) return;
    const format = readPhaseEditor(form, { participants: [] }, [], showToast);
    if (!format) return;
    leagueOptions.push(name);
    leagueTeams[name] = [];
    tournamentSettings[name] = {
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""),
      globalBanPick: form.elements.namedItem("globalBanPick").checked,
      rawData: calendar ? { calendar } : {},
      ...format,
      participants: []
    };
    try {
      await persistTournamentChanges();
      openTournament = tournamentSettings[name].id;
      await finishDatabaseWrite("Tournament created in Supabase.");
    } catch (error) {
      await showDatabaseWriteError("Tournament", error);
    }
  });
  document.querySelectorAll("[data-edit-tournament]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const oldName = form.dataset.editTournament;
    const newName = form.elements.namedItem("name").value.trim();
    if (newName !== oldName && leagueOptions.some((entry) => entry.toLowerCase() === newName.toLowerCase())) {
      showToast("A tournament with that name already exists.");
      return;
    }
    if (newName !== oldName && (Object.values(matchDetails).some((match) => match.league === oldName)
      || [...teamRosters.keys()].some((key) => key.startsWith(`${oldName}|`) && teamRosters.get(key).length))) {
      showToast("Rename is blocked while rosters or match history refer to this tournament.");
      return;
    }
    const config = tournamentSettings[oldName];
    const calendar = readCalendar(form, showToast);
    if (calendar === false) return;
    const format = readPhaseEditor(form, config, Object.values(matchDetails).filter(m => m.league === oldName), showToast);
    if (!format) return;
    config.rawData = { ...config.rawData, calendar };
    config.globalBanPick = form.elements.namedItem("globalBanPick").checked;
    for (const participant of config.participants) participant.entryPhase = entryFor(config, participant);
    Object.assign(config, format);
    if (newName !== oldName) {
      const teams = leagueTeams[oldName];
      leagueOptions[leagueOptions.indexOf(oldName)] = newName;
      delete leagueTeams[oldName];
      leagueTeams[newName] = teams;
      delete tournamentSettings[oldName];
      tournamentSettings[newName] = config;
      Object.values(matchDetails).forEach((match) => {
        if (match.league === oldName) {
          match.league = newName;
          match.games?.forEach((game) => [...game.playersA, ...game.playersB].forEach((player) => {
            if (player.playerId) player.playerId = player.playerId.replace(oldName, newName);
          }));
        }
      });
      for (const [key, roster] of teamRosters) {
        if (key.startsWith(`${oldName}|`)) {
          teamRosters.delete(key);
          const team = key.slice(oldName.length + 1);
          teamRosters.set(rosterKey(newName, team), roster.map((player) => ({ ...player, id: player.id.replace(oldName, newName) })));
        }
      }
    }
    try {
      await persistTournamentChanges();
      await finishDatabaseWrite("Tournament settings saved to Supabase.");
    } catch (error) {
      await showDatabaseWriteError("Tournament settings", error);
    }
  }));
  document.querySelectorAll("[data-add-participant]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (addingParticipant) return;
    const tournament = form.dataset.addParticipant;
    const team = form.elements.namedItem("team").value.trim();
    const abbreviation = form.elements.namedItem("abbreviation").value.trim().toUpperCase();
    if (!team || !abbreviation) {
      showToast("Enter a team name and abbreviation.");
      return;
    }
    const participant = { team, abbreviation, route: form.elements.namedItem("route").value, ...participantPlacement(form) };
    addingParticipant = true;
    const workspace = form.closest(".tournament-list");
    workspace.inert = true;
    try {
      // The sync endpoint replaces the tournament list. Merge into a fresh snapshot.
      const { settings } = applyDatabaseRows(await productionDatabaseAdapter.load());
      const config = settings[tournament];
      if (!config || config.id !== tournamentSettings[tournament]?.id) throw new Error("Tournament changed. Reopen Tournaments.");
      if (config.participants.some(entry => entry.team.toLowerCase() === team.toLowerCase())) {
        showToast("This team is already in the tournament.");
        return;
      }
      if (!phasesFor(config).some(p => p.name === participant.entryPhase)) throw new Error("Phase changed. Reopen Tournaments.");
      linkParticipant(settings, tournament, participant, form.elements.namedItem("linkedTeam").value);
      config.participants.push(participant);
      await persistTournamentChanges(settings);
      form.reset();
      await finishDatabaseWrite("Team added to tournament in Supabase.");
    } catch (error) {
      showToast(`Team registration was not saved: ${error.message}`);
    } finally {
      workspace.inert = false;
      addingParticipant = false;
    }
  }));
  document.querySelectorAll("[data-toggle-participant]").forEach((button) => button.addEventListener("click", () => {
    const team = button.dataset.toggleParticipant;
    const row = button.closest(".tournament-card")?.querySelector(`[data-participant-edit-row="${CSS.escape(team)}"]`);
    if (!row) return;
    const placeholder = row.querySelector("[data-linked-team-field]");
    if (placeholder) {
      const league = row.querySelector("form").dataset.tournament;
      const participant = tournamentSettings[league].participants.find(p => p.team === team);
      placeholder.outerHTML = linkedTeamField(league, participant);
    }
    row.hidden = !row.hidden;
    button.setAttribute("aria-expanded", String(!row.hidden));
  }));
  document.querySelectorAll("[data-cancel-participant]").forEach((button) => button.addEventListener("click", () => {
    const row = button.closest("[data-participant-edit-row]");
    if (row) row.hidden = true;
    button.closest(".tournament-card")?.querySelector(`[data-toggle-participant="${CSS.escape(button.dataset.cancelParticipant)}"]`)?.setAttribute("aria-expanded", "false");
  }));
  document.querySelectorAll("[data-edit-participant]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const tournament = form.dataset.tournament;
    const oldName = form.dataset.editParticipant;
    const newName = form.elements.namedItem("team").value.trim();
    const abbreviation = form.elements.namedItem("abbreviation").value.trim().toUpperCase();
    if (!newName || !abbreviation) {
      showToast("Enter a team name and abbreviation.");
      return;
    }
    const route = form.elements.namedItem("route").value;
    const config = tournamentSettings[tournament];
    const participants = config.participants;
    const previous = participants.find(p => p.team === oldName);
    const placement = participantPlacement(form, previous);
    const history = Object.values(matchDetails).filter(m => m.league === tournament && usesParticipant(m, previous, config));
    if ((oldName !== newName || placement.region !== (previous.region || "")) &&
      history.some(m => isRelay(phasesFor(config).find(p => p.name === m.phase)))) {
      showToast("This team or region is linked to a relay match. Move the match first.");
      return;
    }
    const phases = phasesFor(config).map(p => p.name);
    if (history.some(m => phases.indexOf(m.phase) < phases.indexOf(placement.entryPhase))) {
      showToast("This team has matches before the selected entry phase.");
      return;
    }
    if (participants.some((participant) => participant.team !== oldName && participant.team.toLowerCase() === newName.toLowerCase())) {
      showToast("This team already exists in the tournament.");
      return;
    }
    const selected = form.elements.namedItem("linkedTeam").value;
    const workspace = form.closest(".tournament-list");
    workspace.inert = true;
    try {
      const { settings } = applyDatabaseRows(await productionDatabaseAdapter.load());
      const current = settings[tournament]?.participants.find(p => p.team === oldName);
      if (!current || current.history?.id !== previous.history?.id) throw new Error("Participant changed. Reopen Tournaments.");
      if (settings[tournament].participants.some(p => p !== current && p.team.toLowerCase() === newName.toLowerCase())) {
        throw new Error("This team already exists in the tournament.");
      }
      linkParticipant(settings, tournament, current, selected, newName);
      if (newName !== oldName) await productionDatabaseAdapter.renameTeam(tournament, oldName, newName);
      Object.assign(current, placement, { team: newName, abbreviation, route });
      await persistTournamentChanges(settings);
      await finishDatabaseWrite("Team details saved to Supabase.");
    } catch (error) {
      await showDatabaseWriteError("Team details", error);
    } finally {
      workspace.inert = false;
    }
  }));
  document.querySelectorAll("[data-remove-participant]").forEach((button) => button.addEventListener("click", async () => {
    if (button.disabled) return;
    const tournament = button.dataset.tournament;
    const team = button.dataset.removeParticipant;
    tournamentSettings[tournament].participants = tournamentSettings[tournament].participants.filter((participant) => participant.team !== team);
    leagueTeams[tournament] = leagueTeams[tournament].filter((participant) => participant !== team);
    teamRosters.delete(rosterKey(tournament, team));
    try {
      await persistTournamentChanges();
      await finishDatabaseWrite("Team removed from tournament in Supabase.");
    } catch (error) {
      await showDatabaseWriteError("Team removal", error);
    }
  }));
  document.querySelectorAll("[data-delete-tournament]").forEach((button) => button.addEventListener("click", async () => {
    if (button.disabled) return;
    const tournament = button.dataset.deleteTournament;
    if (!window.confirm(`Delete ${tournament} and its participants?`)) return;
    const id = tournamentSettings[tournament].id || tournament;
    leagueOptions.splice(leagueOptions.indexOf(tournament), 1);
    delete leagueTeams[tournament];
    delete tournamentSettings[tournament];
    for (const key of teamRosters.keys()) if (key.startsWith(`${tournament}|`)) teamRosters.delete(key);
    try {
      await persistTournamentChanges();
      if (highlightedTournament === id) highlightTournament("");
      if (openTournament === id) openTournament = "";
      await finishDatabaseWrite("Tournament deleted from Supabase.");
    } catch (error) {
      await showDatabaseWriteError("Tournament deletion", error);
    }
  }));
}

function syncRosterRoleFields(form) {
  const roleSelect = form.elements.namedItem("role");
  const secondarySelect = form.elements.namedItem("secondaryRole");
  const statusSelect = form.elements.namedItem("status");
  if (!roleSelect || !secondarySelect || !statusSelect) return;
  const isPlayer = playerRoles.includes(roleSelect.value);
  secondarySelect.disabled = !isPlayer;
  statusSelect.disabled = !isPlayer;
  [...secondarySelect.options].forEach((option) => {
    option.disabled = !!option.value && option.value === roleSelect.value;
  });
  if (!isPlayer || secondarySelect.value === roleSelect.value) secondarySelect.value = "";
  if (!isPlayer) statusSelect.value = "starter";
}

function getRosterFormRoles(form) {
  const role = form.elements.namedItem("role").value;
  const isPlayer = playerRoles.includes(role);
  const secondaryRole = isPlayer ? form.elements.namedItem("secondaryRole").value : "";
  return {
    role,
    secondaryRole,
    isSubstitute: isPlayer && form.elements.namedItem("status").value === "substitute",
  };
}

function bindRosterManagement() {
  document.querySelectorAll(".roster-add-form, .roster-edit-form").forEach((form) => {
    syncRosterRoleFields(form);
    form.elements.namedItem("role")?.addEventListener("change", () => syncRosterRoleFields(form));
  });
  document.querySelectorAll("[data-add-roster]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const tournament = form.dataset.addRoster;
    const team = form.dataset.rosterTeam;
    const name = form.elements.namedItem("name").value.trim();
    const identity = form.elements.namedItem("identity").value.trim();
    const { role, secondaryRole, isSubstitute } = getRosterFormRoles(form);
    if (secondaryRole === role) {
      showToast("Second role must be different from the primary role.");
      return;
    }
    const members = getTeamRoster(tournament, team);
    const sameNameAndRole = members.filter((member) => member.name.toLowerCase() === name.toLowerCase() && member.role === role);
    if (sameNameAndRole.length && (!identity || sameNameAndRole.some((member) => member.identity?.toLowerCase() === identity.toLowerCase()))) {
      showToast("This nickname and role already exist. Add a unique identity note to distinguish this player.");
      return;
    }
    try {
      await productionDatabaseAdapter.saveRoster({ name, identity, role, secondaryRole, isSubstitute, tournament, team });
      await finishDatabaseWrite("Roster member saved to Supabase.");
    } catch (error) {
      await showDatabaseWriteError("Roster member", error);
    }
  }));
  document.querySelectorAll("[data-toggle-roster-edit]").forEach((button) => button.addEventListener("click", () => {
    const form = document.querySelector(`[data-edit-roster="${CSS.escape(button.dataset.toggleRosterEdit)}"]`);
    if (!form) return;
    form.hidden = !form.hidden;
    button.setAttribute("aria-expanded", String(!form.hidden));
  }));
  document.querySelectorAll("[data-edit-roster]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const id = form.dataset.editRoster;
    const tournament = form.dataset.rosterTournament;
    const team = form.dataset.rosterTeam;
    const name = form.elements.namedItem("name").value.trim();
    const identity = form.elements.namedItem("identity").value.trim();
    const { role, secondaryRole, isSubstitute } = getRosterFormRoles(form);
    if (secondaryRole === role) {
      showToast("Second role must be different from the primary role.");
      return;
    }
    const members = getTeamRoster(tournament, team);
    const duplicate = members.some((member) => member.id !== id && member.name.toLowerCase() === name.toLowerCase() && member.role === role
      && (!identity || member.identity?.toLowerCase() === identity.toLowerCase()));
    if (duplicate) {
      showToast("This nickname and role already exist. Add a unique identity note to distinguish this player.");
      return;
    }
    try {
      const old = members.find(m=>m.id===id);
      const previousNames = [...new Set([...(old?.aliases || []), ...(old && old.name!==name ? [old.name] : [])])];
      await productionDatabaseAdapter.saveRoster({ id, name, identity, role, secondaryRole, isSubstitute, tournament, team, previousNames });
      await finishDatabaseWrite("Roster member updated in Supabase.");
    } catch (error) {
      await showDatabaseWriteError("Roster member", error);
    }
  }));
  document.querySelectorAll("[data-remove-roster]").forEach((button) => button.addEventListener("click", async () => {
    if (button.disabled) return;
    const id = button.dataset.removeRoster;
    try {
      await productionDatabaseAdapter.deleteRoster(id);
      await finishDatabaseWrite("Roster member removed from Supabase.");
    } catch (error) {
      await showDatabaseWriteError("Roster deletion", error);
    }
  }));
}

function resolveComparisonPair(ids, [left, right], preferredOpponents = () => []) {
  const first = ids.includes(left) ? left : ids.find((id) => id !== right) || ids[0] || "";
  if (right !== first && ids.includes(right)) return [first, right];
  const candidates = [...preferredOpponents(first), ...ids];
  const second = candidates.find((id) => id !== first && ids.includes(id)) || "";
  return [first, second];
}

function bindCompareControls(league) {
  const selections = comparisonSelections.get(league) || { teams: ["", ""], players: ["", ""] };
  comparisonSelections.set(league, selections);
  const select = (id) => pageContent.querySelector(id);
  const leagueSelect = select("[data-module-league]");
  const modes = pageContent.querySelectorAll("[data-h2h-mode]");
  const panels = pageContent.querySelectorAll("[data-h2h-panel]");
  const controls = {
    teams: [select("#compare-team-a"), select("#compare-team-b")],
    players: [select("#compare-player-a"), select("#compare-player-b")],
  };
  const writtenMarkup = new Map([[leagueSelect, renderModuleLeagueOptions()]]);
  const setMarkup = (element, markup) => {
    if (writtenMarkup.get(element) === markup) return;
    const focusedMatch = element.contains(document.activeElement) ? document.activeElement.dataset.openMatch : "";
    element.innerHTML = markup;
    writtenMarkup.set(element, markup);
    if (focusedMatch) {
      [...element.querySelectorAll("[data-open-match]")].find((row) => row.dataset.openMatch === focusedMatch)?.focus({ preventScroll: true });
    }
  };
  const setOptions = (mode, entries, label) => {
    const singular = mode === "teams" ? "team" : "player";
    const options = `<option value="" disabled>Select a ${singular}</option>` + entries.map(({ id, text }) =>
      `<option value="${escapeHTML(id)}">${escapeHTML(text)}</option>`
    ).join("");
    controls[mode].forEach((element, index) => {
      setMarkup(element, options);
      if (element.value !== selections[mode][index]) element.value = selections[mode][index];
      element.disabled = entries.length <= index;
      if (element.disabled && !entries.length) element.options[0].textContent = `No ${label} available`;
    });
  };

  function updateTeams() {
    const groups = league === "all" ? teamHistory.groups : null;
    const teams = groups ? [...groups.keys()] : getLeagueTeams(league);
    const label = id => groups?.get(id)?.label || id;
    const preferred = team => getCompletedMatches(league).flatMap(match => {
      const a = comparisonTeamId(league, match, match.teamA);
      const b = comparisonTeamId(league, match, match.teamB);
      return a === team ? [b] : b === team ? [a] : [];
    });
    const [teamA, teamB] = selections.teams = resolveComparisonPair(teams, selections.teams, preferred);
    setOptions("teams", teams.map(id => ({ id, text: label(id) })), "teams");
    const matches = getHeadToHead(teamA, teamB, league);
    const winsA = matches.filter((match) => match.winner === teamA).length;
    const winsB = matches.filter((match) => match.winner === teamB).length;
    for (const [side, id] of [["a", teamA], ["b", teamB]]) {
      select("#compare-name-" + side).textContent = label(id) || "–";
      const aliases = select("#compare-aliases-" + side);
      aliases.textContent = groups?.get(id)?.aliases || "";
      aliases.hidden = !aliases.textContent;
    }
    select("#compare-score").textContent = teamA && teamB ? `${winsA} : ${winsB}` : "–";
    setMarkup(select("#compare-match-list"), renderComparedMatches(matches));
  }

  function updatePlayers() {
    const players = collectPlayerStats(league,getCompletedMatches(league),league==="all");
    const preferred = (id) => {
      const opponents = new Set();
      if (!id) return opponents;
      for (const match of getCompletedMatches(league)) {
        for (const game of match.games) {
          if (findGamePlayer(game.playersA, id, match, match.teamA, league)) {
            game.playersB.forEach((player) => opponents.add(getGamePlayerId(match, match.teamB, player, league)));
          }
          if (findGamePlayer(game.playersB, id, match, match.teamB, league)) {
            game.playersA.forEach((player) => opponents.add(getGamePlayerId(match, match.teamA, player, league)));
          }
        }
      }
      return opponents;
    };
    const [idA, idB] = selections.players = resolveComparisonPair(players.map((player) => player.id), selections.players, preferred);
    setOptions("players", players.map((player) => ({
      id: player.id,
      text: [player.name, player.team, player.lane].filter(Boolean).join(" · "),
    })), "players");
    const entryA = players.find((player) => player.id === idA);
    const entryB = players.find((player) => player.id === idB);
    setMarkup(select("#player-h2h-content"), renderPlayerHeadToHeadStats(entryA, entryB, getPlayerHeadToHead(idA, idB, league)));
  }

  const updateActive = () => comparisonMode === "teams" ? updateTeams() : updatePlayers();
  for (const [mode, elements] of Object.entries(controls)) {
    elements.forEach((element, index) => element.addEventListener("change", () => {
      const pair = selections[mode];
      const other = 1 - index;
      // Picking the other side swaps the pair instead of comparing an entry to itself.
      if (element.value === pair[other]) pair[other] = pair[index];
      pair[index] = element.value;
      updateActive();
    }));
  }
  panels.forEach((panel) => {
    const openComparedMatch = (target) => {
      const row = target.closest("[data-open-match]");
      if (row) openMatchDetails(row.dataset.openMatch);
    };
    panel.addEventListener("click", (event) => openComparedMatch(event.target));
    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (!event.target.closest("[data-open-match]")) return;
      event.preventDefault();
      openComparedMatch(event.target);
    });
  });
  function showMode() {
    modes.forEach((tab) => {
      const active = tab.dataset.h2hMode === comparisonMode;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-pressed", String(active));
    });
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.h2hPanel !== comparisonMode;
    });
    updateActive();
  }
  modes.forEach((button) => button.addEventListener("click", () => {
    comparisonMode = button.dataset.h2hMode;
    showMode();
  }));
  showMode();
  return () => {
    if (league !== "all" && !leagueOptions.includes(league)) {
      renderModulePage("compare", "all");
      return;
    }
    setMarkup(leagueSelect, renderModuleLeagueOptions());
    if (leagueSelect.value !== league) leagueSelect.value = league;
    updateActive();
  };
}

function bindMatchPage(league) {
  const addMatchButton = document.querySelector("#add-match-button");
  addMatchButton.hidden = !productionDatabaseAdapter?.canWrite;
  const bulk = document.querySelector("#bulk-import");
  bulk.hidden = addMatchButton.hidden;
  bulk.onclick = () => openImport({
    adapter: productionDatabaseAdapter, load: async()=>applyDatabaseRows(await productionDatabaseAdapter.load()),
    league:getSelectedLeague(), leagues:leagueOptions, esc:escapeHTML, open:openInsights,
    refresh:finishDatabaseWrite, lanes, matchRosterName
  });
  addMatchButton.addEventListener("click", () => requestAdminAccess());
  const search = document.querySelector("#match-search");
  search.value = matchResultsQuery;
  search.addEventListener("input", () => {
    matchResultsQuery = search.value;
    matchPages.result = 1;
    updateResults();
  });
  for (const list of ["upcoming", "result"]) {
    const pagination = document.querySelector(`#${list}-pagination`);
    pagination.addEventListener("click", (event) => {
      const page = Number(event.target.closest("[data-result-page]")?.dataset.resultPage);
      if (!page || page === matchPages[list]) return;
      matchPages[list] = page;
      if (list === "upcoming") renderUpcoming(getFilteredSchedules());
      else updateResults();
      pagination.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
      pagination.closest("section").querySelector(".section-heading").scrollIntoView({ block: "start" });
    });
  }
  for (const selector of ["#result-filter", "#league-select"]) {
    document.querySelector(selector).addEventListener("change", (event) => {
      matchPages.upcoming = matchPages.result = 1;
      document.querySelector("#league-select").value = event.target.value;
      updateLeagueView();
    });
  }
  for (const selector of ["#schedule-list", "#results-body"]) {
    document.querySelector(selector).addEventListener("click", (event) => {
      if (event.target.closest(".row-video-link")) return;
      const row = event.target.closest("[data-match-id]");
      if (row) openMatchDetails(row.dataset.matchId);
    });
  }
  syncMatchLeagueOptions(league);
  updateLeagueView();
}

function syncMatchLeagueOptions(selected) {
  const selector = document.querySelector("#league-select");
  if (!selector) return;
  selector.innerHTML = `<option value="All leagues">All leagues</option>${leagueOptions.map((league) => `<option>${escapeHTML(league)}</option>`).join("")}`;
  selector.value = selected ?? "All leagues";
  syncResultLeagueOptions();
}

function syncResultLeagueOptions() {
  const selector = document.querySelector("#league-select");
  const resultFilter = document.querySelector("#result-filter");
  if (!selector || !resultFilter) return;
  resultFilter.innerHTML = [...selector.options].map((option) =>
    `<option value="${escapeHTML(option.value)}">${escapeHTML(option.textContent)}</option>`
  ).join("");
  resultFilter.value = selector.value;
}

function getResultPageButtons(totalPages, currentPage) {
  if (totalPages <= 10) return Array.from({ length: totalPages }, (_, index) => index + 1);
  const pages = new Set([1, totalPages]);
  const start = Math.max(2, Math.min(currentPage - 2, totalPages - 5));
  for (let page = start; page <= Math.min(totalPages - 1, start + 4); page += 1) pages.add(page);
  const sorted = [...pages].sort((a, b) => a - b);
  return sorted.flatMap((page, index) => index > 0 && page - sorted[index - 1] > 1 ? [null, page] : [page]);
}

function paginateMatches(list, matches) {
  const totalPages = Math.ceil(matches.length / matchesPerPage);
  const currentPage = Math.max(1, Math.min(matchPages[list], totalPages));
  matchPages[list] = currentPage;
  document.querySelector(`#${list}-count`).textContent = `${matches.length} ${matches.length === 1 ? "match" : "matches"}`;
  renderMatchPagination(document.querySelector(`#${list}-pagination`), totalPages, currentPage);
  const start = (currentPage - 1) * matchesPerPage;
  return matches.slice(start, start + matchesPerPage);
}

function renderMatchPagination(pagination, totalPages, currentPage) {
  pagination.hidden = totalPages < 2;
  const pageKey = `${totalPages}/${currentPage}`;
  if (pagination.dataset.pages === pageKey) return;
  pagination.dataset.pages = pageKey;
  pagination.innerHTML = totalPages < 2 ? "" : getResultPageButtons(totalPages, currentPage).map((page) =>
    page === null ? '<span class="result-page-gap" aria-hidden="true">…</span>'
      : `<button type="button" class="result-page-button" data-result-page="${page}" aria-label="Page ${page}" ${page === currentPage ? 'aria-current="page"' : ""}>${page}</button>`
  ).join("");
}

function updateResults() {
  const query = document.querySelector("#match-search").value.trim().toLowerCase();
  const selectedLeague = document.querySelector("#result-filter").value === "All leagues"
    ? "all"
    : document.querySelector("#result-filter").value;
  const rows = [...document.querySelectorAll("#results-body .result-row")];
  const matches = rows.filter((row) => row.dataset.teams.includes(query)
    && (selectedLeague === "all" || row.dataset.league === selectedLeague));
  const visibleRows = new Set(paginateMatches("result", matches));
  rows.forEach((row) => { row.hidden = !visibleRows.has(row); });
  document.querySelector("#no-results").hidden = matches.length > 0;
}

function getSelectedLeague() {
  const selected = document.querySelector("#league-select").value;
  return selected === "All leagues" ? "all" : selected;
}

function getScheduleSortTime(match) {
  const instant = getMatchInstant(match);
  if (instant) return instant.getTime();
  // Keep a date-only fixture after timed games on the same date.
  const endOfDay = Date.parse(`${match.dateISO}T23:59:59.999+07:00`);
  return Number.isFinite(endOfDay) ? endOfDay : Infinity;
}

function getFilteredSchedules(league = getSelectedLeague()) {
  return Object.entries(matchDetails)
    .filter(([, match]) => !match.finished && (league === "all" || match.league === league))
    .map(([id, match]) => ({ match: { id, ...match }, time: getScheduleSortTime(match) }))
    .sort((a, b) => a.time === b.time ? 0 : a.time - b.time)
    .map(({ match }) => match);
}

function dateFromISO(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function getThisWeekRange() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const daysSinceMonday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - daysSinceMonday);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

function updateLeagueView() {
  const league = getSelectedLeague();
  syncResultLeagueOptions();
  renderCompleted(league);
  const finishedMatches = Object.values(matchDetails).filter((match) =>
    match.finished && (league === "all" || match.league === league)
  );
  const scheduledMatches = getFilteredSchedules(league);
  renderUpcoming(scheduledMatches);
  const participatingTeams = new Set();
  [...finishedMatches, ...scheduledMatches].forEach((match) => {
    participatingTeams.add(match.teamA);
    participatingTeams.add(match.teamB);
  });

  const { start, end } = getThisWeekRange();
  const weekSchedules = scheduledMatches.filter((match) => {
    const date = getMatchInstant(match) || dateFromISO(match.dateISO);
    return date >= start && date <= end;
  });
  const totalMatches = finishedMatches.length + scheduledMatches.length;
  document.querySelector('[data-stat="total-matches"]').textContent = totalMatches;
  document.querySelector('[data-stat="weekly-schedules"]').textContent = weekSchedules.length;
  document.querySelector('[data-stat="teams"]').textContent = participatingTeams.size;
  document.querySelector('[data-stat="recorded"]').textContent = finishedMatches.length;
  document.querySelector('[data-stat="remaining"]').textContent = scheduledMatches.length;
  const selectedLeagueCount = league === "all" ? leagueOptions.length : 1;
  document.querySelector('[data-stat="leagues"]').textContent = `${selectedLeagueCount} ${selectedLeagueCount === 1 ? "league" : "leagues"} selected`;

  updateResults();
  updateFeaturedMatch(scheduledMatches.find(isFixtureInProgress) || scheduledMatches[0]);
}

function renderMatchRowActions(match) {
  const url = URL.canParse(match.streamUrl) ? new URL(match.streamUrl) : null;
  const label = match.finished || match.games?.length ? "Open replay" : "Open stream";
  const video = url && ["https:", "http:"].includes(url.protocol)
    ? `<a class="row-action row-video-link" href="${escapeHTML(url.href)}" target="_blank" rel="noopener noreferrer" aria-label="${label}" title="${label}"></a>`
    : "";
  return `<div class="match-row-actions"><span class="format-pill">${escapeHTML(match.format)}</span>${video}<button type="button" class="row-action" data-match-id="${escapeHTML(match.id)}" aria-label="View ${escapeHTML(match.teamA)} vs ${escapeHTML(match.teamB)} details" title="Match details">↗</button></div>`;
}

function matchStageLabel(match) {
  const phase = displayPhase(tournamentSettings[match.league], match.phase);
  return isKnockout(phase) ? formatPlayoffStage(match.stage, isDouble(phase)) : match.stage;
}

function renderUpcoming(scheduled) {
  document.querySelector("#schedule-list").innerHTML = paginateMatches("upcoming", scheduled).map((match) => {
    const { year, month, day } = getMatchLocalDateParts(match) || {};
    const monthName = day && month ? new Intl.DateTimeFormat("en-US", { month: "short" }).format(new Date(year, month - 1, day)).toUpperCase() : "TBD";
    return `<article class="schedule-row" data-match-id="${escapeHTML(match.id)}" data-league="${escapeHTML(match.league)}">
      <div class="schedule-date"><strong>${day ? String(day).padStart(2, "0") : "—"}</strong><span>${monthName}</span></div>
      <div class="schedule-time">${escapeHTML(getMatchLocalTime(match) || "Time TBD")}</div>
      <div class="schedule-teams"><strong>${escapeHTML(match.teamA)}</strong><span class="schedule-vs">vs</span><strong>${escapeHTML(match.teamB)}</strong></div>
      <div class="schedule-league">${escapeHTML(match.league)}</div>
      <span class="stage-pill" title="${escapeHTML(match.stage)}">${escapeHTML(matchStageLabel(match))}</span>
      ${renderMatchRowActions(match)}
    </article>`;
  }).join("");
}

function renderCompleted(league) {
  const allMatches = Object.entries(matchDetails).map(([id, match]) => ({ id, ...match }));
  const completed = allMatches.filter((match) => match.finished
    && (league === "all" || match.league === league))
    .sort((a, b) => {
      const timeA = getMatchInstant(a)?.getTime() || 0;
      const timeB = getMatchInstant(b)?.getTime() || 0;
      return timeB - timeA;
    });
  document.querySelector("#results-body").innerHTML = completed.map((match) => {
    const teamAWon = match.scoreA > match.scoreB;
    const { year, month, day } = getMatchLocalDateParts(match) || {};
    const monthName = day && month ? new Intl.DateTimeFormat("en-US", { month: "short" }).format(new Date(year, month - 1, day)).toUpperCase() : "TBD";
    return `<article class="schedule-row result-row" data-teams="${escapeHTML(`${match.teamA} ${match.teamB}`.toLowerCase())}" data-match-id="${escapeHTML(match.id)}" data-league="${escapeHTML(match.league)}">
      <div class="schedule-date"><strong>${day ? String(day).padStart(2, "0") : "—"}</strong><span>${monthName}</span></div>
      <div class="schedule-time">${escapeHTML(getMatchLocalTime(match) || "Time TBD")}</div>
      <div class="schedule-teams result-schedule-teams"><strong class="${teamAWon ? "result-winner" : ""}">${escapeHTML(match.teamA)}</strong><span class="result-score">${match.scoreA}</span><span class="score-separator">–</span><span class="result-score">${match.scoreB}</span><strong class="${!teamAWon ? "result-winner" : ""}">${escapeHTML(match.teamB)}</strong></div>
      <div class="schedule-league">${escapeHTML(match.league)}</div>
      <span class="stage-pill" title="${escapeHTML(match.stage)}">${escapeHTML(matchStageLabel(match))}</span>
      ${renderMatchRowActions(match)}
    </article>`;
  }).join("");
  if (!completed.length) {
    document.querySelector("#no-results").hidden = false;
    document.querySelector("#no-results").textContent = "No completed matches in this selection.";
  } else {
    document.querySelector("#no-results").textContent = "No matches found.";
  }
}

function isFixtureInProgress(match) {
  return !match.finished && (match.scoreA > 0 || match.scoreB > 0) && !!match.games?.length;
}

function updateFeaturedMatch(match) {
  const card = document.querySelector("#next-match-card");
  card.hidden = !match;
  if (!match) return;
  const inProgress = isFixtureInProgress(match);
  card.classList.toggle("fixture-in-progress", inProgress);
  card.querySelector(".fixture-status").hidden = !inProgress;
  card.querySelector(".versus").textContent = inProgress ? `${match.scoreA}–${match.scoreB}` : "VS";
  card.querySelector(".match-format").textContent = `${matchStageLabel(match).toUpperCase()} · ${match.format}`;
  const teamBlocks = card.querySelectorAll(".team-copy strong");
  teamBlocks[0].textContent = match.teamA;
  teamBlocks[1].textContent = match.teamB;
  card.querySelector(".match-details").innerHTML = `
    <button type="button" class="text-button" id="next-match-detail">View match details <span>→</span></button>`;
  card.querySelector("#next-match-detail").addEventListener("click", () => openMatchDetails(match.id));
}

function updateEntryPrimaryAction() {
  const continueButton = document.querySelector("#continue-to-entry");
  continueButton.innerHTML = editingMatchId && entryGameDrafts.length
    ? 'Edit game results <span>→</span>'
    : 'Enter results <span>→</span>';
  document.querySelector("#save-match-button").textContent = "Save game results";
}

function openModal(matchId = "") {
  document.querySelector("#match-form").reset();
  entryGameDrafts = [];
  syncEntryLeagueOptions();
  if (matchId) {
    const match = matchDetails[matchId];
    if (!match) {
      showToast("This match is no longer available.");
      return;
    }
    editingMatchId = matchId;
    document.querySelector("#entry-league").value = match.league;
    syncEntryPhaseOptions(match.league, match.phase);
    syncEntryTeamOptions();
    document.querySelector("#entry-team-a").value = match.teamA;
    document.querySelector("#entry-team-b").value = match.teamB;
    if (match.stage) setEntryStageValue(match.stage);
    document.querySelector("#entry-bracket-order").value = match.bracketOrder ?? "";
    document.querySelector("#entry-format").value = match.format;
    document.querySelector("#entry-date").value = match.dateISO || toDateInputValue(match.date);
    document.querySelector("#entry-time").value = match.entryTime || toTimeInputValue(match.time || match.date);
    document.querySelector("#entry-stream").value = match.streamUrl || "";
    document.querySelector("#entry-match-notes").value = match.matchNotes || "";
    entryGameDrafts = (match.games || []).map((game) => ({
      winner: game.winner || "",
      clubA: game.clubA, clubB: game.clubB,
      duration: game.duration === "—" ? "" : game.duration,
      blueSide: game.blueSide || "A",
      bansA: [...(game.bansA || [])],
      bansB: [...(game.bansB || [])],
      banNotesA: game.banNotesA || "",
      banNotesB: game.banNotesB || "",
      objectivesA: { Tyrant: 0, "Shadow Tyrant": 0, Tempest: 0, Overlord: 0, "Shadow Overlord": 0, Towers: 0, ...(game.objectivesA || {}) },
      objectivesB: { Tyrant: 0, "Shadow Tyrant": 0, Tempest: 0, Overlord: 0, "Shadow Overlord": 0, Towers: 0, ...(game.objectivesB || {}) },
      picksA: game.playersA.map((pick) => ({ ...pick, multiKills: { ...pick.multiKills } })),
      picksB: game.playersB.map((pick) => ({ ...pick, multiKills: { ...pick.multiKills } })),
    }));
    document.querySelector("#modal-title").textContent = "Edit match";
    updateEntryPrimaryAction();
  } else {
    editingMatchId = "";
    document.querySelector("#modal-title").textContent = "Add a match";
    updateEntryPrimaryAction();
  }
  const showExistingResults = entryGameDrafts.length > 0;
  if (showExistingResults) {
    syncEntryGameDraftCount();
    currentEntryGame = 1;
    renderEntryGameTabs();
    renderEntryGamePanel();
    updateEntrySeriesScore();
  }
  showEntryStep(showExistingResults ? 2 : 1);
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  const entryModal = modal.querySelector(".entry-modal");
  const closeButton = modal.querySelector(".modal-heading .close-modal");
  requestAnimationFrame(() => {
    entryModal.scrollTop = 0;
    closeButton.focus({ preventScroll: true });
  });
}

function toTimeInputValue(value) {
  const text = String(value || "").trim();
  if (/^\d{2}:\d{2}$/.test(text)) return text;
  const wallTime = text.match(/^(\d{1,2})\.(\d{2})$/);
  if (wallTime) return `${wallTime[1].padStart(2, "0")}:${wallTime[2]}`;
  const match = text.match(/(\d{1,2}):(\d{2})\s*(AM|PM)(?:\s*WIB)?$/i);
  if (!match) return "";
  let hours = Number(match[1]) % 12;
  if (match[3].toUpperCase() === "PM") hours += 12;
  return `${String(hours).padStart(2, "0")}:${match[2]}`;
}

function toDateInputValue(value) {
  const match = String(value || "").match(/\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (!match) return "";
  const date = new Date(`${match[1]} ${match[2]}, ${match[3]} 12:00:00`);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function syncEntryLeagueOptions() {
  const selector = document.querySelector("#entry-league");
  if (!selector) return;
  const currentLeague = document.querySelector("#league-select")?.value;
  selector.innerHTML = `<option value="">Select a league</option>${leagueOptions.map((league) => `<option>${escapeHTML(league)}</option>`).join("")}`;
  if (leagueOptions.includes(currentLeague)) selector.value = currentLeague;
  else selector.value = getHighlightedLeague() || leagueOptions[0] || "";
  syncEntryPhaseOptions(selector.value);
  syncEntryTeamOptions();
}

function syncEntryPhaseOptions(tournament, selected) {
  const selector = document.querySelector("#entry-phase");
  const phases = phasesFor(tournamentSettings[tournament]);
  selector.replaceChildren(...phases.map(p => new Option(p.name, p.name)));
  selector.value = selected || phases[0].name;
  syncEntryStageOptions(tournament);
}

function syncEntryStageOptions(tournament) {
  const config = tournamentSettings[tournament];
  const phase = displayPhase(config, document.querySelector("#entry-phase").value);
  const order = document.querySelector("#entry-bracket-order");
  order.disabled = !isKnockout(phase);
  order.closest("label").hidden = order.disabled;
  order.value = "";
  if (!phase) return;
  const stages = stageOptions(phase, phase.name === "Playoffs" && config?.playInEnabled);
  document.querySelector("#entry-stage").replaceChildren(...stages.map(s => new Option(s, s)), new Option("Custom stage…", "__custom__"));
  setEntryStageValue(stages[0]);
}

function getEntryStageValue() {
  const stageSelect = document.querySelector("#entry-stage");
  if (!stageSelect) return "";
  return stageSelect.value === "__custom__"
    ? document.querySelector("#entry-custom-stage").value.trim()
    : stageSelect.value;
}

function setEntryStageValue(stage) {
  const stageSelect = document.querySelector("#entry-stage");
  const customInput = document.querySelector("#entry-custom-stage");
  const normalizedStage = String(stage || "").trim();
  if ([...stageSelect.options].some((option) => option.value === normalizedStage)) {
    stageSelect.value = normalizedStage;
    customInput.value = "";
    customInput.hidden = true;
    customInput.required = false;
  } else {
    stageSelect.value = "__custom__";
    customInput.value = normalizedStage;
    customInput.hidden = false;
    customInput.required = true;
  }
}

function relayClubs() {
  const config = tournamentSettings[document.querySelector("#entry-league").value];
  const phase = phasesFor(config).find(p => p.name === document.querySelector("#entry-phase").value);
  if (!isRelay(phase)) return null;
  const teams = new Set(eligibleTeams(config, phase.name));
  const regions = new Map();
  for (const {team, region} of config.participants) {
    if (!teams.has(team)) continue;
    const key = region || team;
    if (!regions.has(key)) regions.set(key, []);
    regions.get(key).push(team);
  }
  return regions;
}

function syncEntryTeamOptions() {
  const league = document.querySelector("#entry-league").value;
  const config = tournamentSettings[league];
  const regions = relayClubs();
  const teams = regions ? [...regions.keys()] : config ? eligibleTeams(config, document.querySelector("#entry-phase").value) : [];
  ["#entry-team-a", "#entry-team-b"].forEach((selectorId) => {
    const selector = document.querySelector(selectorId);
    const currentTeam = selector.value;
    selector.innerHTML = `<option value="">Select a team</option>${teams.map((team) => `<option>${escapeHTML(team)}</option>`).join("")}`;
    if (teams.includes(currentTeam)) selector.value = currentTeam;
  });
}

function closeAdminAccess() {
  adminAccessModal.hidden = true;
  document.body.style.overflow = "";
  document.querySelector("#admin-access-form").reset();
  document.querySelector("#admin-access-error").hidden = true;
}

function closeModal() {
  modal.querySelector(".entry-modal").scrollTop = 0;
  modal.hidden = true;
  document.body.style.overflow = "";
  editingMatchId = "";
}

function showEntryStep(step) {
  document.querySelector("#entry-step-two").hidden = step !== 2;
  document.querySelector(".entry-info-actions").hidden = step === 2;
}

function selectedTeamNames() {
  return {
    teamA: document.querySelector("#entry-team-a").value,
    teamB: document.querySelector("#entry-team-b").value
  };
}

function createBlankEntryGame(index) {
  const tournament = document.querySelector("#entry-league").value;
  const { teamA, teamB } = selectedTeamNames();
  const regions = relayClubs();
  const clubA = regions?.get(teamA)?.[0];
  const clubB = regions?.get(teamB)?.[0];
  const rosterA = getTeamRoster(tournament, clubA || teamA);
  const rosterB = getTeamRoster(tournament, clubB || teamB);
  const createPicks = (roster) => {
    const usedIds = new Set();
    return lanes.map((lane) => {
      const player = findRosterPlayerForLane(roster, lane, usedIds);
      if (player?.id) usedIds.add(player.id);
      return {
        playerId: player?.id || "",
        lane,
        hero: "",
        player: player?.name || "",
        kills: 0, deaths: 0, assists: 0, gold: 0, damage: 0, damageTaken: 0,
        multiKills: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, mvp: false, firstBlood: false
      };
    });
  };
  return {
    winner: "",
    duration: "",
    blueSide: index % 2 === 0 ? "A" : "B",
    bansA: ["", "", "", ""],
    bansB: ["", "", "", ""],
    banNotesA: "",
    banNotesB: "",
    objectivesA: { Tyrant: 0, "Shadow Tyrant": 0, Tempest: 0, Overlord: 0, "Shadow Overlord": 0, Towers: 0 },
    objectivesB: { Tyrant: 0, "Shadow Tyrant": 0, Tempest: 0, Overlord: 0, "Shadow Overlord": 0, Towers: 0 },
    clubA, clubB,
    picksA: createPicks(rosterA),
    picksB: createPicks(rosterB)
  };
}

function syncEntryGameDraftCount() {
  if (!entryGameDrafts.length) return false;
  const maxGames = Number(document.querySelector("#entry-format").value.match(/\d+/)?.[0]) || 1;
  const previousLength = entryGameDrafts.length;
  if (previousLength < maxGames) {
    for (let index = previousLength; index < maxGames; index += 1) entryGameDrafts.push(createBlankEntryGame(index));
  } else if (previousLength > maxGames) {
    entryGameDrafts = entryGameDrafts.slice(0, maxGames);
  }
  if (entryGameDrafts.length === previousLength) return false;
  currentEntryGame = Math.min(currentEntryGame, entryGameDrafts.length);
  renderEntryGameTabs();
  renderEntryGamePanel();
  updateEntrySeriesScore();
  return true;
}

function prepareEntryStepTwo() {
  const form = document.querySelector("#match-form");
  if (!form.reportValidity()) return;
  const { teamA, teamB } = selectedTeamNames();
  if (teamA === teamB) {
    showToast("Choose two different teams.");
    return;
  }
  if (editingMatchId && entryGameDrafts.length) {
    syncEntryGameDraftCount();
    currentEntryGame = 1;
    renderEntryGameTabs();
    renderEntryGamePanel();
    updateEntrySeriesScore();
    showEntryStep(2);
    return;
  }
  const maxGames = Number(document.querySelector("#entry-format").value.match(/\d+/)?.[0]) || 1;
  entryGameDrafts = Array.from({ length: maxGames }, (_, index) => createBlankEntryGame(index));
  currentEntryGame = 1;
  renderEntryGameTabs();
  renderEntryGamePanel();
  updateEntrySeriesScore();
  showEntryStep(2);
  document.querySelector("#entry-game-tabs button")?.focus();
}

async function saveEntrySchedule(button) {
  const form = document.querySelector("#match-form");
  if (!form.reportValidity()) return;
  const { teamA, teamB } = selectedTeamNames();
  if (teamA === teamB) {
    showToast("Choose two different teams.");
    return;
  }
  if (entryGameDrafts.some((game) => game.winner) || matchDetails[editingMatchId]?.games.length) {
    showToast("Use Save game results to keep the recorded games and update the schedule.");
    return;
  }
  button.disabled = true;
  try {
    const preview = buildEntryPreviewMatch();
    await productionDatabaseAdapter.saveSchedule({ ...preview, finished: false, games: [] }, editingMatchId);
    closeModal();
    await finishDatabaseWrite("Match schedule saved to Supabase.");
  } catch (error) {
    showToast(`Schedule was not saved: ${error.message}`);
  } finally {
    button.disabled = false;
  }
}

function renderEntryGameTabs() {
  document.querySelector("#entry-game-tabs").innerHTML = entryGameDrafts.map((_, index) =>
    `<button type="button" role="tab" data-entry-game="${index + 1}" aria-selected="${currentEntryGame === index + 1}">Game ${index + 1}</button>`
  ).join("");
}

function calculateEntryKp(game, side, index) {
  const players = game[`picks${side}`];
  const teamKills = players.reduce((total, player) => total + (Number(player.kills) || 0), 0);
  const player = players[index];
  return teamKills ? Math.round(((Number(player.kills) + Number(player.assists)) / teamKills) * 100) : 0;
}

function refreshEntryKpCells(game, side) {
  game[`picks${side}`].forEach((_, index) => {
    const cell = document.querySelector(`[data-entry-kp="${side}-${index}"]`);
    if (cell) cell.textContent = `${calculateEntryKp(game, side, index)}%`;
  });
}

function renderEntryGamePanel() {
  const { teamA, teamB } = selectedTeamNames();
  const game = entryGameDrafts[currentEntryGame - 1];
  const regions = relayClubs();
  const clubSelectors = regions ? ["A", "B"].map(side => {
    const region = side === "A" ? teamA : teamB;
    const clubs = regions.get(region) || [];
    return `<label class="field-label">${escapeHTML(region)} · Playing team<select data-club="${side}">${clubs.map(club =>
      `<option ${game[`club${side}`] === club ? "selected" : ""}>${escapeHTML(club)}</option>`).join("")}</select></label>`;
  }).join("") : "";
  const winnerOptions = `<option value="">Not played</option><option value="${escapeHTML(teamA)}" ${game.winner === teamA ? "selected" : ""}>${escapeHTML(teamA)}</option><option value="${escapeHTML(teamB)}" ${game.winner === teamB ? "selected" : ""}>${escapeHTML(teamB)}</option>`;
  const renderPlayerTable = (side, team) => `<div class="entry-team-stats"><h3>${escapeHTML(team)} · ${side === game.blueSide ? "BLUE SIDE" : "RED SIDE"}</h3><div class="entry-stats-scroll"><table class="entry-stats-table"><thead><tr><th>ROLE</th><th>PLAYER</th><th>HERO</th><th>K</th><th>D</th><th>A</th><th>GOLD</th><th title="Hero damage">DMG</th><th title="Damage taken">TAKEN</th><th>KP</th><th>1K</th><th>2K</th><th>3K</th><th>4K</th><th>5K</th><th>MVP</th><th title="First Blood">FB</th></tr></thead><tbody>${lanes.map((lane, index) => {
    const pick = game[`picks${side}`][index];
    const roster = getTeamRoster(document.querySelector("#entry-league").value, team).filter((player) => canPlayLane(player, lane));
    const playerListId = `entry-player-options-${side}-${index}`;
    const playerOptions = roster.map((player) => {
      const roleNote = [player.role, player.secondaryRole, player.isSubstitute ? "SUBS" : ""].filter(Boolean).join(" · ");
      return `<option value="${escapeHTML(player.name)}" label="${escapeHTML(player.identity ? `${player.identity} · ${roleNote}` : roleNote)}"></option>`;
    }).join("");
    return `<tr><th scope="row">${renderLaneLabel(lane, true)}</th>
      <td><input list="${playerListId}" autocomplete="off" placeholder="Type player" aria-label="${escapeHTML(team)} ${escapeHTML(lane)} player" data-entry-side="${side}" data-entry-lane="${index}" data-entry-pick="player" value="${escapeHTML(pick.player || "")}" /><datalist id="${playerListId}">${playerOptions}</datalist></td>
      <td><input list="entry-hero-options" autocomplete="off" placeholder="Type hero" aria-label="${escapeHTML(team)} ${escapeHTML(lane)} hero" data-entry-side="${side}" data-entry-lane="${index}" data-entry-pick="hero" value="${escapeHTML(pick.hero || "")}" /></td>
      ${["kills", "deaths", "assists"].map((stat) => `<td><input type="number" min="0" step="1" aria-label="${escapeHTML(team)} ${escapeHTML(lane)} ${stat}" data-entry-side="${side}" data-entry-lane="${index}" data-entry-pick="${stat}" value="${pick[stat]}" /></td>`).join("")}
      ${["gold", "damage", "damageTaken"].map((stat) => `<td><input type="number" min="0" aria-label="${escapeHTML(team)} ${escapeHTML(lane)} ${stat}" data-entry-side="${side}" data-entry-lane="${index}" data-entry-pick="${stat}" value="${pick[stat]}" /></td>`).join("")}
      <td class="entry-kp-cell" data-entry-kp="${side}-${index}">${calculateEntryKp(game, side, index)}%</td>
      ${[1, 2, 3, 4, 5].map((count) => `<td><input type="number" min="0" aria-label="${escapeHTML(team)} ${escapeHTML(lane)} ${count} kill streaks" data-entry-side="${side}" data-entry-lane="${index}" data-entry-multi-kill="${count}" value="${pick.multiKills?.[count] || 0}" /></td>`).join("")}
      <td><input type="radio" name="entry-game-mvp" aria-label="${escapeHTML(team)} ${escapeHTML(lane)} MVP" data-entry-side="${side}" data-entry-lane="${index}" data-entry-award="mvp" ${pick.mvp ? "checked" : ""} /></td>
      <td><input type="radio" name="entry-game-firstblood" aria-label="${escapeHTML(team)} ${escapeHTML(lane)} first blood" data-entry-side="${side}" data-entry-lane="${index}" data-entry-award="firstBlood" ${pick.firstBlood ? "checked" : ""} /></td></tr>`;
  }).join("")}</tbody></table></div></div>`;
  const sidePicker = `<div class="side-choice-row" role="group" aria-label="Choose the blue-side team">
    <span>BLUE SIDE</span>
    <button type="button" class="side-choice ${game.blueSide === "A" ? "selected-blue" : ""}" data-blue-side="A" aria-pressed="${game.blueSide === "A"}">${escapeHTML(teamA)}</button>
    <button type="button" class="side-choice ${game.blueSide === "B" ? "selected-blue" : ""}" data-blue-side="B" aria-pressed="${game.blueSide === "B"}">${escapeHTML(teamB)}</button>
    <small>The other team automatically starts on Red.</small>
  </div>`;
  const renderBans = (side, team) => `<div class="entry-ban-team"><strong>${escapeHTML(team)}</strong><div class="entry-ban-selects">${Array.from({ length: 4 }, (_, index) => {
    const selectedHero = game[`bans${side}`][index] || "";
    return `<label><span>Ban ${index + 1}</span><input list="entry-hero-options" autocomplete="off" placeholder="Type hero" value="${escapeHTML(selectedHero)}" data-entry-side="${side}" data-entry-ban-index="${index}" aria-label="${escapeHTML(team)} banned hero ${index + 1}" /></label>`;
  }).join("")}</div><label class="field-label">Ban notes <input maxlength="250" value="${escapeHTML(game[`banNotes${side}`] || "")}" data-entry-ban-notes data-entry-side="${side}" placeholder="e.g. Ban skipped or penalty" aria-label="${escapeHTML(team)} ban notes" /></label></div>`;
  const heroDatalist = `<datalist id="entry-hero-options">${heroOptions.map((hero) => `<option value="${escapeHTML(hero)}"></option>`).join("")}</datalist>`;
  const objectives = ["Tyrant", "Shadow Tyrant", "Tempest", "Overlord", "Shadow Overlord", "Towers"];
  const renderObjectives = (side, team) => `<div class="entry-objective-team"><strong>${escapeHTML(team)}</strong>${objectives.map((objective) =>
    `<label>${escapeHTML(objective)}<input type="number" min="0" max="99" data-entry-side="${side}" data-entry-objective="${escapeHTML(objective)}" value="${game[`objectives${side}`][objective] || 0}" /></label>`
  ).join("")}</div>`;
  document.querySelector("#entry-game-panel").innerHTML = `
    <div class="entry-sheet-import">
      <button type="button" class="button button-secondary" data-import-entry-sheet>Paste Excel · Game ${currentEntryGame}</button>
      <small>Copy the headers and 10 player rows for this game.</small>
      <input data-entry-sheet-fallback type="text" autocomplete="off" aria-label="Paste copied Excel range" placeholder="Press Ctrl+V to paste here" hidden>
      <p class="entry-sheet-error" data-entry-sheet-error role="alert" hidden></p>
    </div>
    <div class="entry-game-toolbar">
      <label class="field-label">Game winner<select data-entry-field="winner">${winnerOptions}</select></label>
      <label class="field-label">Duration<input data-entry-field="duration" value="${escapeHTML(game.duration)}" placeholder="e.g. 18:42" /></label>
    </div>
    ${clubSelectors ? `<div class="entry-game-toolbar">${clubSelectors}</div>` : ""}
    ${sidePicker}
    ${heroDatalist}
    <section class="entry-bans-section"><div class="entry-bans-heading"><strong>BANNED HEROES</strong><span>Paste a column or row of bans for one team. Leave unused slots blank.</span></div><div class="entry-bans-grid">${renderBans("A", teamA)}${renderBans("B", teamB)}</div></section>
    <p class="input-helper">Edit each cell directly, or paste tab-separated rows from a spreadsheet. KP is recalculated automatically and skipped during paste.${tournamentSettings[document.querySelector("#entry-league").value]?.globalBanPick ? " Global Ban & Pick prevents each team from reusing its own earlier picks in this series." : ""}</p>
    ${renderPlayerTable("A", game.clubA || teamA)}${renderPlayerTable("B", game.clubB || teamB)}
    <section class="entry-objectives"><div class="entry-objective-heading"><strong>OBJECTIVES TAKEN</strong><span>Enter counts directly or paste spreadsheet rows.</span></div>
      ${renderObjectives("A", teamA)}${renderObjectives("B", teamB)}
    </section>`;
}

function updateEntrySeriesScore() {
  const { teamA, teamB } = selectedTeamNames();
  const scoreA = entryGameDrafts.filter((game) => game.winner === teamA).length;
  const scoreB = entryGameDrafts.filter((game) => game.winner === teamB).length;
  document.querySelector("#entry-score-label-a").textContent = teamA;
  document.querySelector("#entry-score-label-b").textContent = teamB;
  document.querySelector("#entry-score-a").value = scoreA;
  document.querySelector("#entry-score-b").value = scoreB;
  const winnerText = !(scoreA || scoreB) ? "Select game winners to record results"
    : scoreA === scoreB ? `Series tied ${scoreA}–${scoreB}`
    : `${scoreA > scoreB ? teamA : teamB} ${entrySeriesHasWinner() ? "wins" : "leads"} ${Math.max(scoreA, scoreB)}–${Math.min(scoreA, scoreB)}`;
  document.querySelector("#entry-series-winner").textContent = winnerText;
}

function entrySeriesHasWinner() {
  const { teamA, teamB } = selectedTeamNames();
  const maxGames = Number(document.querySelector("#entry-format").value.match(/\d+/)?.[0]) || 1;
  const requiredWins = Math.floor(maxGames / 2) + 1;
  const winsA = entryGameDrafts.filter((game) => game.winner === teamA).length;
  const winsB = entryGameDrafts.filter((game) => game.winner === teamB).length;
  return Math.max(winsA, winsB) >= requiredWins;
}

function buildEntryPreviewMatch() {
  const { teamA, teamB } = selectedTeamNames();
  const isCompleted = entrySeriesHasWinner();
  const games = entryGameDrafts
    .map((draft, index) => ({ draft, index }))
    .filter(({ draft }) => draft.winner)
    .map(({ draft, index }) => ({
      gameNumber: index + 1,
      winner: draft.winner,
      clubA: draft.clubA, clubB: draft.clubB,
      duration: draft.duration || "—",
      blueSide: draft.blueSide,
      bansA: Array.from({ length: 4 }, (_, slot) => (draft.bansA[slot] || "").trim()),
      bansB: Array.from({ length: 4 }, (_, slot) => (draft.bansB[slot] || "").trim()),
      banNotesA: draft.banNotesA.trim(),
      banNotesB: draft.banNotesB.trim(),
      objectivesA: draft.objectivesA,
      objectivesB: draft.objectivesB,
      playersA: draft.picksA.map((player) => ({ ...player, multiKills: { ...player.multiKills }, kills: player.kills, deaths: player.deaths, assists: player.assists })),
      playersB: draft.picksB.map((player) => ({ ...player, multiKills: { ...player.multiKills }, kills: player.kills, deaths: player.deaths, assists: player.assists }))
    }));
  const scoreA = games.filter((game) => game.winner === teamA).length;
  const scoreB = games.filter((game) => game.winner === teamB).length;
  const rawDate = document.querySelector("#match-form input[type='date']").value;
  const phase = document.querySelector("#entry-phase").value;
  const stage = getEntryStageValue() || phase;
  const config = tournamentSettings[document.querySelector("#entry-league").value];
  const matchNotes = document.querySelector("#entry-match-notes").value.trim();
  return {
    league: document.querySelector("#entry-league").value,
    teamA, teamB, scoreA, scoreB,
    format: document.querySelector("#entry-format").value,
    phase,
    knockout: isKnockout(phasesFor(config).find(p => p.name === phase)),
    bracketOrder: document.querySelector("#entry-bracket-order:enabled")?.valueAsNumber || undefined,
    stage,
    time: document.querySelector("#entry-time").value,
    streamUrl: document.querySelector("#entry-stream").value.trim(),
    matchNotes: matchNotes || (matchDetails[editingMatchId]?.matchNotes ? "" : undefined),
    globalBanPick: tournamentSettings[document.querySelector("#entry-league").value]?.globalBanPick || false,
    dateISO: rawDate,
    finished: isCompleted,
    games
  };
}

function renderDraftSide(teamName, players, winner, side, blueSide) {
  const picks = players.map((player) => {
    const multikills = [1, 2, 3, 4, 5]
      .filter((count) => Number(player.multiKills?.[count]) > 0)
      .map((count) => `<b class="pick-multikill"><span>${count}K</span> ×${player.multiKills[count]}</b>`)
      .join("");
    return `<div class="draft-pick ${player.mvp ? "mvp-pick" : ""}">
      <span class="pick-lane">${renderLaneLabel(player.lane, true)}</span>
      <span class="pick-identity"><span class="pick-player">${profileLink(player.careerId,player.player)}${player.mvp ? '<b class="pick-tag mvp-flag">MVP</b>' : ""}${player.firstBlood ? '<b class="pick-tag first-blood">FIRST BLOOD</b>' : ""}</span><span class="pick-hero">${escapeHTML(player.hero)}</span></span>
      <span class="pick-kda"><b>${player.kills}</b><i>/</i><b>${player.deaths}</b><i>/</i><b>${player.assists}</b></span>
      <span class="pick-extra-stats"><span><b>KP</b> ${calculatePlayerKp(players, player)}%</span><span><b>GOLD</b> ${Number(player.gold || 0).toLocaleString("en-US")}</span><span><b>HERO DMG</b> ${Number(player.damage || 0).toLocaleString("en-US")}</span><span><b>TAKEN</b> ${Number(player.damageTaken || 0).toLocaleString("en-US")}</span></span>
      ${multikills ? `<span class="pick-multikills">${multikills}</span>` : ""}
    </div>`;
  }).join("");
  return `<section class="draft-side ${winner === teamName ? "winning-side" : ""}">
    <header class="draft-side-heading">
      <div><strong>${escapeHTML(teamName)}</strong><span>${winner === teamName ? "GAME WINNER" : "TEAM STATS"}</span></div>
      <b class="${side === blueSide ? "blue-side" : "red-side"}">${side === blueSide ? "BLUE" : "RED"}</b>
    </header>
    <div class="draft-picks">${picks}</div>
  </section>`;
}

function renderObjectiveSummary(objectives) {
  return Object.entries(objectives)
    .filter(([, count]) => count > 0)
    .map(([objective, count]) => `<span class="objective-chip">${objective}<b>×${count}</b></span>`)
    .join("");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function renderGameTeam(team, winner, hasWinner, badgeFirst = false) {
  const won = team === winner;
  const result = hasWinner ? `<small class="game-result-badge ${won ? "game-result-win" : "game-result-loss"}">${won ? "WIN" : "LOSS"}</small>` : "";
  const name = `<span>${escapeHTML(team)}</span>`;
  return `<span class="game-score-team">${badgeFirst ? result + name : name + result}</span>`;
}

function renderGameHeader(match, game, seriesScore) {
  const hasWinner = game.winner === match.teamA || game.winner === match.teamB;
  const expanded = !collapsedGames.has(game.gameNumber);
  return `<button type="button" class="game-toggle" data-game-toggle="${game.gameNumber}"
      aria-expanded="${expanded}" aria-controls="game-detail-${game.gameNumber}">
    <span class="game-card-heading">
      <span class="game-heading-label"><strong>GAME ${game.gameNumber}</strong><span>${escapeHTML(game.duration)}</span></span>
      <span class="game-score-strip">
        ${renderGameTeam(match.teamA, game.winner, hasWinner)}
        <strong aria-label="Series score after game ${game.gameNumber}: ${seriesScore.a}–${seriesScore.b}">${seriesScore.a}<i>:</i>${seriesScore.b}</strong>
        ${renderGameTeam(match.teamB, game.winner, hasWinner, true)}
      </span>
      <span class="game-chevron" aria-hidden="true">${expanded ? "−" : "+"}</span>
    </span>
  </button>`;
}

function renderBroadcastGame(match, game, seriesScore) {
  if (game.clubA || game.clubB) {
    const teamA = game.clubA || match.teamA, teamB = game.clubB || match.teamB;
    game = { ...game, winner: game.winner === match.teamA ? teamA : game.winner === match.teamB ? teamB : "" };
    match = { ...match, teamA, teamB };
  }
  const renderBanSide = (side) => {
    const bans = game[`bans${side}`].filter(Boolean);
    const notes = game[`banNotes${side}`];
    return `<div class="ban-side"><b>${escapeHTML(match[`team${side}`])}</b>${bans.length ? bans.map((hero) => `<i>${escapeHTML(hero)}</i>`).join("") : "<i>No bans recorded</i>"}${notes ? `<small class="ban-notes">${escapeHTML(notes)}</small>` : ""}</div>`;
  };
  return `<article class="game-card">
    ${renderGameHeader(match, game, seriesScore)}
    <div class="game-details" id="game-detail-${game.gameNumber}" ${collapsedGames.has(game.gameNumber) ? "hidden" : ""}>
      <section class="game-bans-section">
        <span class="game-section-label">BANNED HEROES</span>
        <div class="game-bans">
          ${renderBanSide("A")}${renderBanSide("B")}
        </div>
      </section>
      <footer class="game-footer">
        <span class="objective-label">OBJECTIVES TAKEN</span>
        <div class="objective-grid">
          <div class="objective-team"><strong>${escapeHTML(match.teamA)}</strong>${renderObjectiveSummary(game.objectivesA)}</div>
          <div class="objective-team"><strong>${escapeHTML(match.teamB)}</strong>${renderObjectiveSummary(game.objectivesB)}</div>
        </div>
      </footer>
      <div class="draft-matchup">
        ${renderDraftSide(match.teamA, game.playersA, game.winner, "A", game.blueSide)}
        <div class="draft-divider"><span>VS</span></div>
        ${renderDraftSide(match.teamB, game.playersB, game.winner, "B", game.blueSide)}
      </div>
    </div>
  </article>`;
}

function renderGameList(match) {
  const allCollapsed = match.games.every((game) => collapsedGames.has(game.gameNumber));
  const seriesScore = { a: 0, b: 0 };
  const games = [...match.games].sort((a, b) => a.gameNumber - b.gameNumber);
  const cards = games.map((game) => {
    if (game.winner === match.teamA) seriesScore.a += 1;
    if (game.winner === match.teamB) seriesScore.b += 1;
    return renderBroadcastGame(match, game, seriesScore);
  });
  return `<div class="detail-game-actions"><span>GAME-BY-GAME BREAKDOWN <b>${games.length} games · ${escapeHTML(match.format)} · Series score</b></span><button type="button" data-games-action>${allCollapsed ? "Show all games" : "Hide all games"}</button></div>
    <div class="game-list" id="game-list">${cards.join("")}</div>`;
}

function renderMatchDetails() {
  const match = matchDetails[currentDetailMatchId];
  if (!match) return;
  const hasResult = match.finished && Number.isInteger(match.scoreA) && Number.isInteger(match.scoreB);
  const hasGames = match.games.length > 0;
  detailModal.querySelector(".eyebrow").textContent = "MATCH BREAKDOWN";
  const canEdit = !!productionDatabaseAdapter?.canWrite;
  const gamesMarkup = hasGames
    ? renderGameList(match)
    : `<div class="detail-empty">This match has not started yet. Game scores, drafts, and player stats will appear here after the result is recorded.</div>`;
  document.querySelector("#detail-title").textContent = `${match.teamA} vs ${match.teamB}`;
  document.querySelector("#detail-content").innerHTML = `
    <div class="detail-summary">
      <div class="detail-team"><strong>${teamLink(match.league,match.teamA)}</strong><small>${hasResult ? (match.scoreA > match.scoreB ? "WIN" : "LOSE") : "TEAM A"}</small></div>
      <div class="detail-score"><div class="detail-score-main">${hasResult || hasGames ? `<strong>${match.scoreA}</strong><span>:</span><strong>${match.scoreB}</strong>` : `<span class="upcoming-label">VS</span>`}</div><small class="match-status">${escapeHTML(match.status || (match.finished ? "Completed" : "Scheduled"))}</small></div>
      <div class="detail-team"><strong>${teamLink(match.league,match.teamB)}</strong><small>${hasResult ? (match.scoreB > match.scoreA ? "WIN" : "LOSE") : "TEAM B"}</small></div>
    </div>
    <div class="detail-meta"><span>${escapeHTML(match.league)}</span><span>${escapeHTML(match.phase === match.stage ? match.stage : match.phase + ": " + match.stage)}</span><span>${escapeHTML(getMatchLocalDate(match))}${getMatchLocalTime(match) ? ` · ${escapeHTML(getMatchLocalTime(match))}` : ""}</span>${match.globalBanPick || tournamentSettings[match.league]?.globalBanPick ? "<span>GLOBAL BAN & PICK</span>" : ""}${match.streamUrl ? `<a class="stream-play-link" href="${escapeHTML(match.streamUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Open stream or replay" title="Open stream or replay"></a>` : ""}${canEdit ? `<button type="button" class="button button-secondary edit-match-button" data-edit-match="${escapeHTML(currentDetailMatchId)}">Edit match</button><button type="button" class="danger-button delete-match-button" data-delete-match="${escapeHTML(currentDetailMatchId)}">Delete match</button>` : ""}</div>
    ${match.matchNotes ? `<section class="match-notes"><h3>Match notes</h3><p>${escapeHTML(match.matchNotes)}</p></section>` : ""}
    ${gamesMarkup}`;
}

function openMatchDetails(matchId) {
  const match = matchDetails[matchId];
  if (!match) return;
  currentDetailMatchId = matchId;
  collapsedGames.clear();
  renderMatchDetails();
  detailModal.querySelector(".detail-modal").scrollTop = 0;
  detailModal.hidden = false;
  document.body.style.overflow = "hidden";
  detailModal.querySelector(".close-detail").focus();
}

function closeMatchDetails() {
  detailModal.hidden = true;
  document.body.style.overflow = "";
}

function requestAdminAccess(afterUnlock = openModal) {
  if (productionDatabaseAdapter?.canWrite) {
    afterUnlock();
    return;
  }
  pendingAdminAction = afterUnlock;
  adminAccessModal.hidden = false;
  document.body.style.overflow = "hidden";
  document.querySelector("#admin-password").focus();
}

navItems.forEach((item) => item.addEventListener("click", () => setPage(item.dataset.page)));
document.querySelectorAll(".close-modal").forEach((button) => button.addEventListener("click", closeModal));
document.querySelectorAll(".close-admin-modal").forEach((button) => button.addEventListener("click", closeAdminAccess));
document.querySelectorAll(".close-detail").forEach((button) => button.addEventListener("click", closeMatchDetails));
document.querySelector("#continue-to-entry").addEventListener("click", prepareEntryStepTwo);
document.querySelectorAll(".save-schedule-button").forEach((button) => button.addEventListener("click", () => saveEntrySchedule(button)));
document.querySelector("#entry-league").addEventListener("change", () => {
  const tournament = document.querySelector("#entry-league").value;
  syncEntryPhaseOptions(tournament);
  syncEntryTeamOptions();
});
document.querySelector("#entry-phase").addEventListener("change", () => {
  syncEntryStageOptions(document.querySelector("#entry-league").value);
  syncEntryTeamOptions();
});
document.querySelector("#entry-format").addEventListener("change", () => {
  if (syncEntryGameDraftCount()) showToast("Game tabs adjusted to the selected match format.");
});
document.querySelector("#entry-stage").addEventListener("change", (event) => {
  const customInput = document.querySelector("#entry-custom-stage");
  customInput.hidden = event.target.value !== "__custom__";
  customInput.required = !customInput.hidden;
  if (!customInput.hidden) customInput.focus();
});
document.querySelector("#entry-game-tabs").addEventListener("click", (event) => {
  const tab = event.target.closest("[data-entry-game]");
  if (!tab) return;
  currentEntryGame = Number(tab.dataset.entryGame);
  renderEntryGameTabs();
  renderEntryGamePanel();
});
function parseEntryPaste(text) {
  const rows = text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  return rows.map((row) => row.split("\t"));
}

document.querySelector("#entry-game-panel").addEventListener("paste", (event) => {
  if (event.target.closest("[data-entry-sheet-fallback], [data-import-entry-sheet]")) {
    event.preventDefault();
    applyEntrySheet(event.currentTarget, event.clipboardData?.getData("text/plain") || "");
    return;
  }
  const target = event.target.closest(".entry-stats-table input, .entry-stats-table select, .entry-ban-selects input, .entry-objective-team input");
  if (!target) return;
  const clipboardText = event.clipboardData?.getData("text/plain") || "";
  if (!clipboardText.includes("\t") && !/[\r\n]/.test(clipboardText)) return;
  const rows = parseEntryPaste(clipboardText);
  const values = target.dataset.entryBanIndex !== undefined ? [rows.flat()] : rows;
  let editorRows;
  let startRowIndex;
  let startColumnIndex;
  const table = target.closest(".entry-stats-table");
  if (table) {
    editorRows = [...table.querySelectorAll("tbody tr")].map((row) =>
      [...row.querySelectorAll('input:not([type="hidden"]), select')]
    );
    const targetRow = target.closest("tr");
    startRowIndex = [...table.querySelectorAll("tbody tr")].indexOf(targetRow);
    startColumnIndex = editorRows[startRowIndex]?.indexOf(target) ?? -1;
  } else {
    const isObjective = !!target.closest(".entry-objective-team");
    const section = target.closest(isObjective ? ".entry-objectives" : ".entry-ban-team");
    const rowSelector = isObjective ? ".entry-objective-team" : ".entry-ban-selects";
    const editorGroups = [...section.querySelectorAll(rowSelector)];
    editorRows = editorGroups.map((group) => [...group.querySelectorAll("input")]);
    const targetGroup = target.closest(rowSelector);
    startRowIndex = editorGroups.indexOf(targetGroup);
    startColumnIndex = editorRows[startRowIndex]?.indexOf(target) ?? -1;
  }
  if (startRowIndex < 0 || startColumnIndex < 0) return;
  event.preventDefault();
  let pastedCellCount = 0;
  let lastEditor = target;
  values.forEach((rowValues, rowOffset) => {
    const editors = editorRows[startRowIndex + rowOffset];
    if (!editors) return;
    rowValues.forEach((rawValue, columnOffset) => {
      const editor = editors[startColumnIndex + columnOffset];
      if (!editor) return;
      const value = rawValue.trim();
      if (editor.type === "radio" || editor.type === "checkbox") {
        editor.checked = /^(1|true|yes|y|x|mvp|first blood)$/i.test(value);
      } else if (editor.type === "number") {
        editor.value = value.replace(/,/g, "");
      } else {
        editor.value = value;
      }
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      editor.dispatchEvent(new Event("change", { bubbles: true }));
      pastedCellCount += 1;
      lastEditor = editor;
    });
  });
  lastEditor.focus({ preventScroll: true });
  showToast(`${pastedCellCount} spreadsheet cells pasted.`);
});
document.querySelector("#entry-game-panel").addEventListener("input", (event) => {
  const input = event.target;
  const game = entryGameDrafts[currentEntryGame - 1];
  if (input.dataset.club) {
    const side = input.dataset.club;
    game[`club${side}`] = input.value;
    const used = new Set();
    const roster = getTeamRoster(document.querySelector("#entry-league").value, input.value);
    for (const pick of game[`picks${side}`]) {
      const member = findRosterPlayerForLane(roster, pick.lane, used);
      pick.player = member?.name || "";
      pick.playerId = member?.id || "";
      if (member) used.add(member.id);
    }
    renderEntryGamePanel();
    return;
  }
  if (input.dataset.entryField === "winner" || input.dataset.entryField === "duration") {
    game[input.dataset.entryField] = input.value;
    if (input.dataset.entryField === "winner") updateEntrySeriesScore();
    return;
  }
  if (input.dataset.entryBanIndex !== undefined) {
    game[`bans${input.dataset.entrySide}`][Number(input.dataset.entryBanIndex)] = input.value;
    return;
  }
  if (input.dataset.entryBanNotes !== undefined) {
    game[`banNotes${input.dataset.entrySide}`] = input.value;
    return;
  }
  if (input.dataset.entryPick) {
    const side = input.dataset.entrySide;
    const laneIndex = Number(input.dataset.entryLane);
    const pick = game[`picks${side}`][laneIndex];
    if (input.dataset.entryPick === "player") {
      const team = game[`club${side}`] || selectedTeamNames()[side === "A" ? "teamA" : "teamB"];
      const typedName = input.value.trim();
      const rosterMember = matchRosterName(getTeamRoster(document.querySelector("#entry-league").value, team), typedName, pick.lane);
      pick.player = rosterMember?.name || typedName;
      pick.playerId = rosterMember?.id || "";
    } else {
      pick[input.dataset.entryPick] = input.type === "number" ? Number(input.value) : input.value;
    }
    if (["kills", "assists"].includes(input.dataset.entryPick)) {
      refreshEntryKpCells(game, side);
    }
  }
  if (input.dataset.entryMultiKill) {
    const { entrySide, entryLane, entryMultiKill } = input.dataset;
    game[`picks${entrySide}`][Number(entryLane)].multiKills[entryMultiKill] = Number(input.value) || 0;
  }
  if (input.dataset.entryObjective) {
    const count = Number(input.value);
    if (Number.isInteger(count) && count >= 0) {
      game[`objectives${input.dataset.entrySide}`][input.dataset.entryObjective] = count;
    }
  }
});
document.querySelector("#entry-game-panel").addEventListener("change", (event) => {
  if (event.target.dataset.entryPick === "player") {
    const { entrySide, entryLane } = event.target.dataset;
    event.target.value = entryGameDrafts[currentEntryGame - 1][`picks${entrySide}`][Number(entryLane)].player;
  }
  if (event.target.dataset.entryField === "winner") updateEntrySeriesScore();
  if (event.target.dataset.entryAward && event.target.checked) {
    const { entrySide, entryLane, entryAward } = event.target.dataset;
    ["A", "B"].forEach((side) => entryGameDrafts[currentEntryGame - 1][`picks${side}`].forEach((player, index) => {
      player[entryAward] = side === entrySide && index === Number(entryLane);
    }));
  }
});
function applyEntrySheet(panel, text) {
  const error = panel.querySelector("[data-entry-sheet-error]");
  const button = panel.querySelector("[data-import-entry-sheet]");
  if (!text.trim()) {
    error.textContent = "Copy the Excel headers and player rows first.";
    error.hidden = false;
    return;
  }
  try {
    const tournament = document.querySelector("#entry-league").value;
    const { teamA, teamB } = selectedTeamNames();
    const teams = Object.fromEntries([["A", teamA], ["B", teamB]].map(([side, name]) => {
      const club = entryGameDrafts[currentEntryGame - 1][`club${side}`] || name;
      const roster = getTeamRoster(tournament, club);
      return [side, {
        name, roster, aliases: [name, club, getTeamAbbreviation(tournament, club)],
        rosterNames: new Set(roster.map((member) => normalizedEntryName(member.name).replace(/\s+/g, " ").toUpperCase())),
      }];
    }));
    const index = currentEntryGame - 1;
    entryGameDrafts[index] = importGameSheet(text, {
      teams, game: entryGameDrafts[index],
      matchPlayer: (side, name, lane) => matchRosterName(teams[side].roster, name, lane),
    });
    renderEntryGamePanel();
    updateEntrySeriesScore();
    panel.querySelector("[data-import-entry-sheet]")?.focus({ preventScroll: true });
    showToast(`Game ${currentEntryGame} filled. Review it, then save the results.`);
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
    button.focus({ preventScroll: true });
  }
}

document.querySelector("#entry-game-panel").addEventListener("click", async (event) => {
  const importButton = event.target.closest("[data-import-entry-sheet]");
  if (importButton) {
    const panel = event.currentTarget;
    const fallback = panel.querySelector("[data-entry-sheet-fallback]");
    const gameAtClick = currentEntryGame;
    importButton.disabled = true;
    let text;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      if (importButton.isConnected) {
        fallback.hidden = false;
        fallback.focus();
      }
      return;
    } finally {
      importButton.disabled = false;
    }
    if (gameAtClick === currentEntryGame && importButton.isConnected && !modal.hidden) applyEntrySheet(panel, text);
    return;
  }
  const blueSideButton = event.target.closest("[data-blue-side]");
  if (blueSideButton) {
    entryGameDrafts[currentEntryGame - 1].blueSide = blueSideButton.dataset.blueSide;
    renderEntryGamePanel();
  }
});
modal.addEventListener("click", (event) => {
  if (event.target === modal) closeModal();
});
adminAccessModal.addEventListener("click", (event) => {
  if (event.target === adminAccessModal) closeAdminAccess();
});
detailModal.addEventListener("click", (event) => {
  if (event.target === detailModal) closeMatchDetails();
  const editMatchButton = event.target.closest("[data-edit-match]");
  if (editMatchButton) {
    const matchId = editMatchButton.dataset.editMatch;
    closeMatchDetails();
    openModal(matchId);
    return;
  }
  const deleteMatchButton = event.target.closest("[data-delete-match]");
  if (deleteMatchButton) {
    const matchId = deleteMatchButton.dataset.deleteMatch;
    const match = matchDetails[matchId];
    if (!match || !window.confirm(`Delete ${match.teamA} vs ${match.teamB}? This cannot be undone.`)) return;
    deleteMatchButton.disabled = true;
    productionDatabaseAdapter.deleteMatch(matchId).then(async () => {
      closeMatchDetails();
      await finishDatabaseWrite("Match deleted from Supabase.");
    }).catch(async (error) => {
      deleteMatchButton.disabled = false;
      await showDatabaseWriteError("Match deletion", error);
    });
    return;
  }
  const allGamesButton = event.target.closest("[data-games-action]");
  if (allGamesButton) {
    const match = matchDetails[currentDetailMatchId];
    const shouldCollapse = !match.games.every((game) => collapsedGames.has(game.gameNumber));
    if (shouldCollapse) match.games.forEach((game) => collapsedGames.add(game.gameNumber));
    else collapsedGames.clear();
    document.querySelector("#game-list").innerHTML = match.games.map((game) => renderBroadcastGame(match, game)).join("");
    allGamesButton.textContent = shouldCollapse ? "Show all games" : "Hide all games";
    return;
  }
  const gameButton = event.target.closest("[data-game-toggle]");
  if (gameButton) {
    const gameNumber = Number(gameButton.dataset.gameToggle);
    const details = document.querySelector(`#game-detail-${gameNumber}`);
    const expanded = details.hidden;
    if (expanded) collapsedGames.delete(gameNumber);
    else collapsedGames.add(gameNumber);
    details.hidden = !expanded;
    gameButton.setAttribute("aria-expanded", String(expanded));
    gameButton.querySelector(".game-chevron").textContent = expanded ? "−" : "+";
    const match = matchDetails[currentDetailMatchId];
    const allCollapsed = match.games.every((game) => collapsedGames.has(game.gameNumber));
    detailModal.querySelector("[data-games-action]").textContent = allCollapsed ? "Show all games" : "Hide all games";
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !document.querySelector("#ins-dialog[open]")) {
    if (!detailModal.hidden) closeMatchDetails();
    else if (!modal.hidden) closeModal();
    else if (!adminAccessModal.hidden) closeAdminAccess();
  }
});
document.querySelector("#access-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const passwordInput = document.querySelector("#access-password");
  const submitButton = event.currentTarget.querySelector("button[type='submit']");
  const accessError = document.querySelector("#access-error");
  submitButton.disabled = true;
  accessError.hidden = true;
  try {
    const isAdmin = await productionDatabaseAdapter.signIn(passwordInput.value);
    if (isAdmin) {
      await productionDatabaseAdapter.signOut();
      throw new Error("Use the Admin button after signing in with the viewer password.");
    }
    productionDatabaseAdapter.canWrite = false;
    await refreshProductionData();
    accessGate.hidden = true;
    appShell.hidden = false;
    updateAdminControls();
    startRealtimeRefresh();
    passwordInput.value = "";
  } catch (error) {
    accessError.textContent = `Could not sign in: ${error.message}`;
    accessError.hidden = false;
  } finally {
    submitButton.disabled = false;
  }
});
document.querySelector("#admin-access-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const passwordInput = document.querySelector("#admin-password");
  const submitButton = event.currentTarget.querySelector("button[type='submit']");
  submitButton.disabled = true;
  const errorMessage = document.querySelector("#admin-access-error");
  errorMessage.hidden = true;
  try {
    const isAdmin = await productionDatabaseAdapter.signInAdmin(passwordInput.value);
    if (!isAdmin) {
      errorMessage.textContent = "Incorrect admin password. Try again.";
      errorMessage.hidden = false;
      passwordInput.select();
      return;
    }
    productionDatabaseAdapter.canWrite = true;
    updateAdminControls();
    await refreshProductionData();
    const action = pendingAdminAction || openModal;
    pendingAdminAction = null;
    closeAdminAccess();
    action();
  } catch (error) {
    errorMessage.textContent = `Could not verify admin access: ${error.message}`;
    errorMessage.hidden = false;
  } finally {
    submitButton.disabled = false;
  }
});
document.querySelector("#sign-out-button").addEventListener("click", () => {
  productionDatabaseAdapter.signOut().then(() => {
    stopRealtimeRefresh();
    productionDatabaseAdapter.canWrite = false;
    matchDetails = {};
    tournamentSettings = {};
    leagueTeams = {};
    leagueOptions = [];
    teamRosters.clear();
    updateAdminControls();
    appShell.hidden = true;
    accessGate.hidden = false;
    document.body.style.overflow = "";
    document.querySelector("#access-form").reset();
    document.querySelector("#access-error").hidden = true;
  }).catch((error) => showToast(`Could not sign out: ${error.message}`));
});
document.querySelector("#admin-toggle-button").addEventListener("click", () => {
  const canEdit = !!productionDatabaseAdapter?.canWrite;
  if (canEdit) {
    showToast("Admin access is active for this session.");
    return;
  }
  requestAdminAccess(() => updateAdminControls());
});
document.querySelector("#match-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  syncEntryGameDraftCount();
  const previewMatch = buildEntryPreviewMatch();
  if (!previewMatch.games.length) {
    showToast("Select the winner of at least one game before saving.");
    return;
  }
  if (previewMatch.games.some((game, index) => game.gameNumber !== index + 1)) {
    showToast("Record games in order. Add the missing earlier game result first.");
    return;
  }
  if (previewMatch.streamUrl && !/^https?:\/\//i.test(previewMatch.streamUrl)) {
    showToast("Use an http or https link for the live stream.");
    return;
  }
  if (previewMatch.games.some((game) => [...game.playersA, ...game.playersB].some((player) => !player.hero.trim()))) {
    showToast("Enter a hero for every player before saving the result.");
    return;
  }
  if (previewMatch.globalBanPick) {
    const usedHeroes = { A: new Set(), B: new Set() };
    for (const game of previewMatch.games) {
      for (const side of ["A", "B"]) {
        const team = side === "A" ? previewMatch.teamA : previewMatch.teamB;
        for (const player of game[`players${side}`]) {
          if (usedHeroes[side].has(player.hero)) {
            showToast(`${team} already picked ${player.hero}. Global Ban & Pick does not allow a team to reuse its own picks in a series.`);
            return;
          }
          usedHeroes[side].add(player.hero);
        }
      }
    }
  }
  for (const game of previewMatch.games) {
    for (const side of ["A", "B"]) {
      const team = side === "A" ? previewMatch.teamA : previewMatch.teamB;
      const bans = game[`bans${side}`].map(normalizedEntryName).filter(Boolean);
      if (new Set(bans).size !== bans.length) {
        showToast(`Remove duplicate bans for ${team} in Game ${game.gameNumber}.`);
        return;
      }
    }
  }
  if (previewMatch.games.some((game) => [...game.playersA, ...game.playersB].some((player) => !player.player.trim()))) {
    showToast("Enter all five player names for both teams before saving the result.");
    return;
  }
  for (const game of previewMatch.games) {
    for (const side of ["A", "B"]) {
      const players = game[`players${side}`].map((player) => normalizedEntryName(player.player));
      if (new Set(players).size !== players.length) {
        const team = side === "A" ? previewMatch.teamA : previewMatch.teamB;
        showToast(`${team} cannot use the same player in more than one role in Game ${game.gameNumber}.`);
        return;
      }
    }
  }
  const requiredWins = Math.floor(entryGameDrafts.length / 2) + 1;
  let winsA = 0;
  let winsB = 0;
  let seriesDecidedAt = -1;
  entryGameDrafts.forEach((game, index) => {
    if (seriesDecidedAt !== -1 || !game.winner) return;
    if (game.winner === previewMatch.teamA) winsA += 1;
    if (game.winner === previewMatch.teamB) winsB += 1;
    if (Math.max(winsA, winsB) === requiredWins) seriesDecidedAt = index;
  });
  if (seriesDecidedAt !== -1 && entryGameDrafts.slice(seriesDecidedAt + 1).some((game) => game.winner)) {
    showToast("Remove game results after the series is decided.");
    return;
  }
  const saveButton = document.querySelector("#save-match-button");
  saveButton.disabled = true;
  try {
    await productionDatabaseAdapter.saveMatch(previewMatch, editingMatchId);
    closeModal();
    await finishDatabaseWrite(previewMatch.finished ? "Series result and game stats saved." : "Game results saved. The series is still in progress.");
  } catch (error) {
    showToast(`Match was not saved: ${error.message}`);
  } finally {
    saveButton.disabled = false;
  }
});
function setTheme(isDark, notify = false) {
  document.documentElement.classList.toggle("dark-mode", isDark);
  document.body.classList.toggle("dark-mode", isDark);
  if (notify) {
    try { localStorage.setItem(themeStorageKey, isDark ? "dark" : "light"); } catch { /* Keep the current page theme. */ }
  }
  if (notify) showToast(isDark ? "Dark mode enabled." : "Light mode enabled.");
}

function toggleTheme() {
  setTheme(!document.body.classList.contains("dark-mode"), true);
}

setTheme(document.documentElement.classList.contains("dark-mode"));
document.querySelector("#theme-button").addEventListener("click", toggleTheme);
document.querySelector("#gate-theme-button").addEventListener("click", toggleTheme);

document.addEventListener("visibilitychange", () => {
  if (canRefreshRealtimeData()) refreshProductionData(true).catch(() => {});
});

window.addEventListener("focus", () => {
  if (canRefreshRealtimeData()) refreshProductionData(true).catch(() => {});
});

