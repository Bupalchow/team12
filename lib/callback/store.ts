import { Alert, CalendarEvent, OutboxItem } from "./types";

interface State {
  alerts: Alert[];
  processed: string[];
  outbox: OutboxItem[];
  calendar: CalendarEvent[];
  clockOffsetMs: number;
  seq: number;
}

const g = globalThis as typeof globalThis & { __callbackState?: State };

export function state(): State {
  if (!g.__callbackState) {
    g.__callbackState = {
      alerts: [],
      processed: [],
      outbox: [],
      calendar: [],
      clockOffsetMs: 0,
      seq: 0,
    };
  }
  return g.__callbackState;
}

/** Virtual clock so demos can "jump +2h" without waiting. */
export function now(): Date {
  return new Date(Date.now() + state().clockOffsetMs);
}

export function advanceClock(minutes: number): void {
  state().clockOffsetMs += minutes * 60_000;
}

export function resetAll(): void {
  g.__callbackState = undefined;
}

export function nextId(prefix: string): string {
  const s = state();
  s.seq += 1;
  return `${prefix}-${s.seq}`;
}
