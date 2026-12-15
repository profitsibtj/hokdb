export type LanePosition = "Clash Lane" | "Jungle" | "Mid Lane" | "Farm Lane" | "Roam" | "Fill" | "Flex";
export type StaffRole = "Coach" | "Analyst" | "Manager";
export type MatchFormat = "Bo1" | "Bo3" | "Bo5" | "Bo7";
export type Side = "A" | "B";

export interface GamePlayerStats {
  playerName: string;
  position: LanePosition;
  hero: string;
  kills: number;
  deaths: number;
  assists: number;
  goldEarned: number;
  heroDamage: number;
  damageTaken: number;
  mvp?: boolean;
  firstBlood?: boolean;
  singleKills?: number;
  doubleKills?: number;
  tripleKills?: number;
  quadraKills?: number;
  pentaKills?: number;
}

export type ObjectiveType = "tyrant" | "shadowTyrant" | "tempest" | "overlord" | "shadowOverlord" | "towers";
export type GameObjectives = Record<ObjectiveType, number>;

export interface Game {
  clubA?: string;
  clubB?: string;
  gameNumber: number;
  winner: Side | null;
  bansA: string[];
  bansB: string[];
  banNotesA?: string;
  banNotesB?: string;
  teamAPlayers: GamePlayerStats[];
  teamBPlayers: GamePlayerStats[];
  blueSide?: Side;
  duration?: string;
  objectivesA?: GameObjectives;
  objectivesB?: GameObjectives;
}

export interface Match {
  id?: string;
  league?: string;
  stage?: string;
  isPlayoff?: boolean;
  format: MatchFormat;
  teamA: string;
  teamB: string;
  scoreA: number;
  scoreB: number;
  winner?: string;
  scheduledAt?: string;
  liveLink?: string;
  matchNotes?: string;
  isFinished?: boolean;
  games: Game[];
}

export interface RosterPlayer {
  id?: string;
  name: string;
  position: LanePosition | StaffRole;
  secondaryPosition?: LanePosition;
  isSubstitute?: boolean;
  team: string;
  league: string;
  previousNames?: string[];
  realName?: string;
}

export interface ScheduleEntry {
  id?: string;
  league?: string;
  matchCode: string;
  teamA?: string;
  teamB?: string;
  format?: MatchFormat;
  scheduledAt: string;
  liveLink?: string;
  matchNotes?: string;
  isPlayoff?: boolean;
  isFinished?: boolean;
}

export interface LeaguePreset {
  id: string;
  name: string;
  defaultFormat?: MatchFormat;
  fearlessDraft: boolean;
  teamsText: string;
  teamAbbreviations?: Record<string, string>;
  teamQualifications?: Record<string, string>;
  teamGroups?: Record<string, string>;
  teamEntryPhases?: Record<string, string>;
  phaseGroups?: Record<string, Record<string, string>>;
  teamRegions?: Record<string, string>;
  phases?: Array<{ name: string; format: string; size?: number; thirdPlace?: boolean; combined?: boolean }>;
  playoffsEnabled?: boolean;
  bracketFormat?: "single-elimination" | "double-elimination";
  playInEnabled?: boolean;
  brackets?: unknown[];
}
