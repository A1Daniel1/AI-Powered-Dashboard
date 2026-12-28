export type Moment = { at: string; value: number };
export type Summary = { avg: number; max: Moment; min: Moment; readings: number; coveragePct: number };

export type Metrics = {
  period: { from: string; to: string };
  summary: Summary & { last: Moment; outages: number; nightlyClosures: number };
  quality: { files: number; uniqueFiles: number; duplicates: unknown[]; gaps: unknown[] };
};

export type DaySummary = Summary & { day: string; weekday: string };
export type Comparison = {
  a: { day: string; avg: number };
  b: { day: string; avg: number };
  diff: number;
  diffPct: number | null;
  commonMinutes: number;
};

export type Outage = {
  start: string;
  end: string;
  minutes: number;
  level: number;
  min: number;
  dropPct: number;
  severity: 'critica' | 'alta' | 'media';
};
export type Outages = { outages: Outage[]; nightlyClosures: Outage[] };

export type Series = { stepMinutes: number; points: { t: string; avg: number | null }[] };
