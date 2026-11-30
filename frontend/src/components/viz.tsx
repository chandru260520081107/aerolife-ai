/** Air-quality visualisations: gauge, pollutant tiles, forecast chart. */
import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ForecastPoint, PollutantReading } from '@aerolife/shared';
import { aqiHex, formatAqi, formatTime } from '../lib/format';

/* ---------------------------------- Gauge --------------------------------- */

/**
 * Radial AQI gauge. Uses SVG stroke-dasharray (no canvas) so it is crisp and
 * accessible; the numeric value is exposed to screen readers as text.
 */
export function AqiGauge({ value, category, color, standardLabel, advice }: { value: number; category: string; color: string; standardLabel: string; advice?: string }) {
  const pct = Math.max(0, Math.min(100, (value / 500) * 100));
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const dash = (pct / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative" role="img" aria-label={`Air Quality Index ${value}, ${category} (${standardLabel})`}>
        <svg width="220" height="220" viewBox="0 0 220 220">
          <circle cx="110" cy="110" r={radius} fill="none" stroke="#e0efe8" strokeWidth="16" />
          <circle
            cx="110"
            cy="110"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="16"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference - dash}`}
            transform="rotate(-90 110 110)"
            style={{ transition: 'stroke-dasharray 600ms ease' }}
          />
          {/* Category band ticks at 50 / 100 / 200 / 300 / 400 */}
          {[50, 100, 200, 300, 400].map((tick) => {
            const angle = (tick / 500) * 2 * Math.PI - Math.PI / 2;
            const inner = radius - 12;
            const outer = radius + 12;
            return (
              <line
                key={tick}
                x1={110 + Math.cos(angle) * inner}
                y1={110 + Math.sin(angle) * inner}
                x2={110 + Math.cos(angle) * outer}
                y2={110 + Math.sin(angle) * outer}
                stroke="#fff"
                strokeWidth="2"
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-5xl font-bold tabular-nums text-forest-950">{formatAqi(value)}</span>
          <span className="text-xs font-semibold uppercase tracking-wider text-forest-600">AQI</span>
          <span className="mt-1 max-w-[130px] text-center text-sm font-semibold" style={{ color }}>
            {category}
          </span>
        </div>
      </div>
      <p className="max-w-[260px] text-center text-xs text-forest-600">{standardLabel}</p>
      {advice ? <p className="max-w-[300px] text-center text-sm text-forest-800">{advice}</p> : null}
    </div>
  );
}

/* ------------------------------ Pollutant grid ---------------------------- */

export function PollutantGrid({ pollutants }: { pollutants: PollutantReading[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {pollutants.map((p) => (
        <li key={p.key} className="rounded-xl border border-forest-100 bg-white p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-forest-600">{p.shortLabel}</span>
            {p.subIndex != null ? (
              <span className="chip bg-forest-100 text-forest-800" title={`Sub-index ${p.subIndex}`}>
                {p.category}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xl font-bold tabular-nums text-forest-950">
            {p.value == null ? '—' : p.value.toFixed(p.value < 10 ? 2 : 1)}
            <span className="ml-1 text-xs font-medium text-forest-600">{p.unit}</span>
          </p>
          {p.value == null ? <p className="text-xs text-forest-500">Not reported by provider</p> : null}
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------ Forecast chart ---------------------------- */

interface ForecastRow {
  time: string;
  aqi: number | null;
  hour: string;
  temp: number | null;
}

function CustomTooltip({ active, payload, timeZone }: { active?: boolean; payload?: Array<{ payload: ForecastRow }>; timeZone?: string }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]!.payload;
  return (
    <div className="rounded-lg border border-forest-200 bg-white px-3 py-2 text-xs shadow-raised">
      <p className="font-semibold text-forest-950">{formatTime(row.time, timeZone)}</p>
      <p className="text-forest-800">AQI {row.aqi == null ? '—' : Math.round(row.aqi)}</p>
      {row.temp != null ? <p className="text-forest-600">{row.temp.toFixed(1)}°C</p> : null}
    </div>
  );
}

/**
 * 24–48h AQI forecast with severity colouring and a "now" marker.
 * Null AQI values are rendered as gaps, never interpolated.
 */
export function ForecastChart({ points, timezone, height = 240, showNow = true }: { points: ForecastPoint[]; timezone?: string; height?: number; showNow?: boolean }) {
  const data = useMemo<ForecastRow[]>(
    () =>
      points.map((p) => ({
        time: p.time,
        aqi: p.aqi,
        temp: p.temperatureC,
        hour: new Intl.DateTimeFormat(undefined, { hour: 'numeric', ...(timezone ? { timeZone: timezone } : {}) }).format(new Date(p.time)),
      })),
    [points, timezone],
  );

  if (data.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-forest-200 p-6 text-center text-sm text-forest-600">
        No forecast available from the provider for this location.
      </p>
    );
  }

  const nowIso = new Date().toISOString();
  const nowIndex = data.findIndex((row) => row.time >= nowIso);

  return (
    <div role="img" aria-label="Air quality index forecast over time" className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="aqiFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2d705a" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#2d705a" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e0efe8" vertical={false} />
          <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#255a4a' }} tickLine={false} axisLine={{ stroke: '#c2dfd2' }} minTickGap={28} />
          <YAxis tick={{ fontSize: 11, fill: '#255a4a' }} tickLine={false} axisLine={false} width={44} />
          <Tooltip content={<CustomTooltip timeZone={timezone} />} />
          {showNow && nowIndex >= 0 ? <ReferenceLine x={data[nowIndex]!.hour} stroke="#0b3d2e" strokeDasharray="4 3" label={{ value: 'now', position: 'insideTopRight', fontSize: 10, fill: '#0b3d2e' }} /> : null}
          <Area type="monotone" dataKey="aqi" stroke="#2d705a" strokeWidth={2.5} fill="url(#aqiFill)" connectNulls={false} dot={false} activeDot={{ r: 4 }} />
          {/* Severity guides */}
          <ReferenceLine y={100} stroke="#a16207" strokeDasharray="4 4" />
          <ReferenceLine y={200} stroke="#c2410c" strokeDasharray="4 4" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Compact sparkline for history (past readings). */
export function HistoryChart({ points, timezone }: { points: ForecastPoint[]; timezone?: string }) {
  const data = useMemo(
    () =>
      points.map((p) => ({
        aqi: p.aqi,
        hour: new Intl.DateTimeFormat(undefined, { hour: 'numeric', ...(timezone ? { timeZone: timezone } : {}) }).format(new Date(p.time)),
      })),
    [points, timezone],
  );

  if (data.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-forest-200 p-4 text-center text-sm text-forest-600">
        Historical readings are not available from this provider yet.
      </p>
    );
  }

  return (
    <div role="img" aria-label="Historical air quality index trend" className="h-40 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e0efe8" vertical={false} />
          <XAxis dataKey="hour" tick={{ fontSize: 10, fill: '#255a4a' }} tickLine={false} axisLine={{ stroke: '#c2dfd2' }} minTickGap={30} />
          <YAxis tick={{ fontSize: 10, fill: '#255a4a' }} tickLine={false} axisLine={false} width={40} />
          <Tooltip content={<CustomTooltip timeZone={timezone} />} />
          <Line type="monotone" dataKey="aqi" stroke="#255a4a" strokeWidth={2} dot={false} connectNulls={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* --------------------------- Category legend ------------------------------ */

export function CategoryLegend({ bands }: { bands: Array<{ label: string; min: number; max: number }> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-forest-700">
      {bands.map((band) => (
        <li key={band.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-full" style={{ background: aqiHex((band.min + Math.min(band.max, band.min + 1)) / 2) }} />
          {band.label} ({band.min}–{band.max})
        </li>
      ))}
    </ul>
  );
}

/** Colored bar chart for CO2e comparison (travel). */
export function EmissionsBars({ rows }: { rows: Array<{ label: string; grams: number; highlight?: boolean }> }) {
  const max = Math.max(...rows.map((r) => r.grams), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((row) => (
        <li key={row.label} className="grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-3 text-sm">
          <span className={`truncate ${row.highlight ? 'font-semibold text-forest-950' : 'text-forest-700'}`}>{row.label}</span>
          <span className="h-5 overflow-hidden rounded-md bg-forest-100" aria-hidden>
            <span
              className="block h-full rounded-md transition-all"
              style={{ width: `${Math.max(2, (row.grams / max) * 100)}%`, background: row.highlight ? '#0b3d2e' : '#63a88c' }}
            />
          </span>
          <span className="tabular-nums text-forest-800">
            {row.grams >= 1000 ? `${(row.grams / 1000).toFixed(2)} kg` : `${Math.round(row.grams)} g`}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Bar chart for impact by week. */
export function WeeklyBars({ rows }: { rows: Array<{ week: string; co2eSavedKg: number }> }) {
  const max = Math.max(...rows.map((r) => r.co2eSavedKg), 0.1);
  return (
    <div role="img" aria-label="Weekly estimated CO2e savings" className="flex h-44 items-end gap-2">
      {rows.length === 0 ? (
        <p className="self-center text-sm text-forest-600">No activity in this period yet.</p>
      ) : (
        rows.map((row) => (
          <div key={row.week} className="group relative flex h-full flex-1 flex-col justify-end gap-1">
            <span className="absolute -top-1 left-1/2 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded bg-forest-950 px-1.5 py-0.5 text-[10px] text-white group-hover:block group-focus-within:block">
              {row.co2eSavedKg.toFixed(2)} kg
            </span>
            <div
              className="w-full rounded-t-md bg-forest-500 transition-all group-hover:bg-forest-700"
              style={{ height: `${Math.max(3, (row.co2eSavedKg / max) * 100)}%` }}
            />
            <span className="truncate text-center text-[10px] text-forest-600">{row.week}</span>
          </div>
        ))
      )}
    </div>
  );
}

export { Cell };
