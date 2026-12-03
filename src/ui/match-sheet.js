const playerColumns = {
  kills: ["K", "KILLS"], deaths: ["D", "DEATHS"], assists: ["A", "ASSISTS"],
  gold: ["GOLD"], damage: ["DAMAGE", "DMG", "HERO DMG"], damageTaken: ["TAKEN", "DMG TAKEN", "HERO TAKEN"],
};
const objectiveColumns = {
  Tyrant: ["TYRANT"], "Shadow Tyrant": ["SDW TYRANT", "SHADOW TYRANT"], Tempest: ["TEMPEST"],
  Overlord: ["OVERLORD"], "Shadow Overlord": ["SDW OVERLORD", "SHADOW OVERLORD"], Towers: ["TOWERS"],
};
const streakColumns = ["SOLO", "DOUBLE", "TRIPLE", "QUADRA", "PENTA"];
const sides = ["A", "B"];
const normalize = (value) => String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase();
const isTrue = (value) => /^(TRUE|1|YES|X)$/i.test(value);

function parseTsv(text) {
  if (text.length > 100_000) throw new Error("Paste the headers and 10 player rows for one game.");
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && (quoted || !cell)) {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = !quoted;
    } else if (!quoted && char === "\t") {
      row.push(cell.trim());
      cell = "";
    } else if (!quoted && (char === "\r" || char === "\n")) {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
      if (char === "\r" && text[i + 1] === "\n") i += 1;
    } else cell += char;
  }
  if (quoted) throw new Error("An Excel cell is incomplete. Copy the range again.");
  return [...rows, [...row, cell.trim()]];
}

function numberCell(value, label) {
  if (!value) return 0;
  const compact = value.replace(/[\s\u00a0]/g, "");
  const numeric = /^\d+$/.test(compact) ? compact
    : /^\d{1,3}(?:,\d{3})+$/.test(compact) ? compact.replaceAll(",", "")
    : /^\d{1,3}(?:\.\d{3})+$/.test(compact) ? compact.replaceAll(".", "") : "";
  const number = Number(numeric);
  if (!numeric || !Number.isSafeInteger(number)) throw new Error(`Invalid ${label}: ${value}.`);
  return number;
}

// A game sheet uses five player rows per team, in Clash → Roam order.
export function importGameSheet(text, { teams, game, matchPlayer }) {
  const rows = parseTsv(text);
  const headerIndex = rows.findIndex((row) => {
    const names = row.map(normalize);
    return names.includes("PLAYER") && (names.includes("PICKED") || names.includes("HERO"));
  });
  if (headerIndex < 0) throw new Error("Copy the Excel column headings together with the player rows. PLAYER and PICKED are required.");
  const header = rows[headerIndex].map(normalize);
  const col = (...aliases) => header.findIndex((name) => aliases.includes(name));
  const playerCol = col("PLAYER");
  const pickCol = col("PICKED", "HERO");
  const banCol = col("BANNED", "BAN");
  const teamCol = col("TEAM");
  const matchCol = col("MATCH");
  const durationCol = col("TIME", "DURATION");
  const mvpCol = col("POM", "MVP");
  const firstBloodCol = col("FIRST BLOOD", "FIRSTBLOOD", "FB");
  const gameLabelsByColumn = new Map(header.flatMap((name, i) =>
    ["GAME", "TOTAL GAME"].includes(name) ? [[i, new Set()]] : []
  ));
  const metadataCols = header.flatMap((name, i) => {
    const named = ["TEAM", "TEAM NAME", "RESULT", "RESULTS", "SIDE", "WIN/LOSS", "W/L"].includes(name);
    const unnamed = !name && i > teamCol && i < (banCol < 0 ? pickCol : banCol);
    return named || unnamed ? [i] : [];
  });
  const teamAliases = Object.fromEntries(sides.map((side) => [side, new Set(teams[side].aliases.map(normalize).filter(Boolean))]));
  const teamRows = { A: [], B: [] };
  const outcomes = { A: new Set(), B: new Set() };
  const sideColors = { A: new Set(), B: new Set() };
  const matchCodes = new Set();
  const durations = new Set();
  let lastTeam;

  for (const row of rows.slice(headerIndex + 1)) {
    if (!row.some(Boolean)) continue;
    if (!row[playerCol] || !row[pickCol]) throw new Error("Every copied player row must include PLAYER and PICKED.");
    if (row[matchCol]) matchCodes.add(normalize(row[matchCol]));
    for (const [index, gameLabels] of gameLabelsByColumn) {
      const number = normalize(row[index]).match(/^(?:GAME\s*)?(\d+)$/)?.[1];
      if (number) gameLabels.add(Number(number));
    }
    // The sheet may repeat team and result fields or leave their headers blank.
    const metadata = metadataCols.map((index) => normalize(row[index]));
    let candidates = sides.filter((side) => metadata.some((value) => teamAliases[side].has(value)));
    if (!candidates.length) candidates = sides.filter((side) => teams[side].rosterNames.has(normalize(row[playerCol])));
    if (candidates.length > 1) throw new Error(`The team for ${row[playerCol]} is ambiguous. Check its TEAM value.`);
    const side = candidates[0] || lastTeam;
    if (!side) throw new Error(`Cannot identify the team for ${row[playerCol]}. Use its tournament team name or abbreviation.`);
    lastTeam = side;
    teamRows[side].push(row);
    metadata.forEach((value) => {
      if (/^(W|WIN|WON|VICTORY)$/.test(value)) outcomes[side].add("win");
      if (/^(L|LOSS|LOSE|LOST|DEFEAT)$/.test(value)) outcomes[side].add("loss");
      if (value === "BLUE" || value === "RED") sideColors[side].add(value);
    });
    if (row[durationCol]) durations.add(row[durationCol]);
  }
  const multipleGames = [...gameLabelsByColumn.values()].some((labels) => labels.size > 1);
  if (multipleGames || matchCodes.size > 1 || durations.size > 1) {
    throw new Error("The selection contains rows from more than one game. Paste one game at a time.");
  }
  if (sides.some((side) => teamRows[side].length !== 5)) {
    throw new Error(`Expected five players per team. Found ${teamRows.A.length} for ${teams.A.name} and ${teamRows.B.length} for ${teams.B.name}.`);
  }
  const applyTeamFlag = (flags, first, second, label) => {
    const eligible = sides.filter((side) => flags[side].has(first) || flags[side === "A" ? "B" : "A"].has(second));
    if (eligible.length > 1) throw new Error(`The sheet has conflicting ${label} values.`);
    return eligible[0];
  };
  const winningSide = applyTeamFlag(outcomes, "win", "loss", "result");
  const blueSide = applyTeamFlag(sideColors, "BLUE", "RED", "side");
  const updated = { ...game, ...(winningSide && { winner: teams[winningSide].name }), ...(blueSide && { blueSide }) };
  if (durations.size) {
    const duration = [...durations][0].replace(/^0+:(?=\d{1,2}:\d{2}$)/, "");
    if (!/^\d{1,3}:\d{2}$/.test(duration) || Number(duration.split(":")[1]) > 59) {
      throw new Error("TIME must be a game duration, for example 15:39.");
    }
    updated.duration = duration;
  }
  for (const side of sides) {
    const players = teamRows[side];
    if (banCol >= 0) {
      const bans = players.map((row) => row[banCol] || "");
      if (bans.slice(4).some(Boolean)) throw new Error(`Only four ban slots are available for ${teams[side].name}.`);
      updated[`bans${side}`] = bans.slice(0, 4);
    }
    const objectives = { ...game[`objectives${side}`] };
    for (const [objective, aliases] of Object.entries(objectiveColumns)) {
      const index = col(...aliases);
      const values = new Set(players.map((row) => row[index]).filter(Boolean).map((value) => numberCell(value, objective)));
      if (values.size > 1) throw new Error(`Conflicting ${objective} totals for ${teams[side].name}.`);
      if (values.size) objectives[objective] = [...values][0];
    }
    updated[`objectives${side}`] = objectives;
    updated[`picks${side}`] = players.map((row, index) => {
      const previous = game[`picks${side}`][index];
      const member = matchPlayer(side, row[playerCol], previous.lane);
      const next = { ...previous, player: member?.name || row[playerCol], playerId: member?.id || "", hero: row[pickCol], multiKills: { ...previous.multiKills } };
      for (const [field, aliases] of Object.entries(playerColumns)) {
        const i = col(...aliases);
        if (i >= 0) next[field] = numberCell(row[i], header[i]);
      }
      streakColumns.forEach((label, streak) => {
        const i = col(label, `${streak + 1}K`);
        if (i >= 0) next.multiKills[streak + 1] = numberCell(row[i], label);
      });
      if (mvpCol >= 0) next.mvp = isTrue(row[mvpCol]);
      if (firstBloodCol >= 0) next.firstBlood = isTrue(row[firstBloodCol]);
      return next;
    });
  }
  for (const [column, key] of [[mvpCol, "mvp"], [firstBloodCol, "firstBlood"]]) {
    if (column >= 0 && [...updated.picksA, ...updated.picksB].filter((pick) => pick[key]).length > 1) {
      throw new Error(`Set only one ${header[column]} per game.`);
    }
  }
  return updated;
}
