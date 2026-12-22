export type ThemeMode = 'light' | 'dark' | 'system';
export type DayType = 'weekday' | 'weekend';
export type TabId = 'route' | 'map' | 'about';
export type TimeMode = 'arriveBy' | 'departAt';

export interface Station {
  id: string;
  name: string;
  lineId: string;
  order: number;
}

export interface MetroLine {
  id: string;
  number: number;
  name: string;
  shortName: string;
  color: string;
  stations: Station[];
}

export interface TransferRule {
  from: string;
  to: string;
  minutes: number;
}

export interface DepartureEntry {
  t: number;
  time: string;
  star?: boolean;
}

export interface ScheduleData {
  updatedAt: string;
  source: string;
  lines: MetroLine[];
  transfers: TransferRule[];
  segmentMinutes: Record<string, number>;
  schedules: Record<DayType, Record<string, Record<string, DepartureEntry[]>>>;
}

export interface RouteLeg {
  line: MetroLine;
  fromStation: Station;
  toStation: Station;
  directionTerminal: Station;
  departMin: number;
  arriveMin: number;
  stopsCount: number;
  requiresBefore22Entry: boolean;
}

export interface RouteTransfer {
  fromStation: Station;
  toStation: Station;
  walkMinutes: number;
  waitMinutes: number;
}

export interface TripOption {
  legs: RouteLeg[];
  /** Transfers occurring BEFORE leg[i+1] (length = legs.length - 1, or special hub walk) */
  transfers: RouteTransfer[];
  transfersCount: number;
  entryBufferMinutes: number;
  enterLobbyMin: number;
  boardFirstTrainMin: number;
  arrivePlatformMin: number;
  exitSurfaceMin: number;
  totalMinutes: number;
  deltaFromTargetMin: number; // <= 0 means on time / early; > 0 means late
  requiresBefore22Entry: boolean;
  clampedTo22Close?: boolean;
  /** Optional smart hint when a 2-transfer path beats a 1-transfer path */
  smartHint?: string;
}
