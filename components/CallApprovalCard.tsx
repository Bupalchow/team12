"use client";

import { useEffect, useMemo, useState } from "react";
import type { CallProposal, TimeSlot } from "@/lib/types";
import { fmtDateTime, fmtRange, fmtTime } from "@/lib/tz";

interface Booked {
  startISO: string;
  endISO?: string;
  meetLink?: string;
  rescheduled?: boolean;
  previousStartISO?: string;
  emailedTo?: string[];
  cc?: string[];
  note?: string;
}

const JOIN_EARLY_MS = 10 * 60_000;

/**
 * Human-in-the-loop card for a customer call request. The TSR sees whether they are free at the
 * requested time (with suggested alternatives when busy), approves a slot, and only then is the
 * Meet invite created and the confirmation email sent. After booking it becomes a Join button
 * that unlocks 10 minutes before the call.
 */
export default function CallApprovalCard({ proposal }: { proposal: CallProposal }) {
  const p = proposal;
  const requested: TimeSlot = { startISO: p.requestedStartISO, endISO: p.requestedEndISO };
  const options = useMemo(() => [requested, ...p.suggestedSlots], [p]); // eslint-disable-line react-hooks/exhaustive-deps
  const [choice, setChoice] = useState<string>(
    (p.tsrFree === false || p.withinShift === false) && p.suggestedSlots[0] ? p.suggestedSlots[0].startISO : p.requestedStartISO
  );
  const [status, setStatus] = useState<"pending" | "booking" | "booked" | "declined" | "error">("pending");
  const [booked, setBooked] = useState<Booked | null>(null);
  const [error, setError] = useState("");
  const [reassigned, setReassigned] = useState<string[] | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  async function approve() {
    setStatus("booking");
    setError("");
    try {
      const res = await fetch("/api/guardian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_callback",
          callback: {
            ticketId: p.ticketId,
            customerName: p.customerName,
            customerEmail: p.customerEmail,
            subject: p.subject,
            quote: p.quote,
            startISO: choice,
            approvedBy: p.tsrEmail || undefined,
            agenda: p.agenda,
            customerTimeZone: p.customerTimeZone,
          },
        }),
      });
      const data = await res.json();
      if (!data.scheduled) throw new Error(data.note || data.error || "booking failed");
      setBooked(data);
      setStatus("booked");
    } catch (e) {
      setError(e instanceof Error ? e.message : "booking failed");
      setStatus("error");
    }
  }

  async function reassign() {
    setStatus("booking");
    setError("");
    try {
      const res = await fetch("/api/guardian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reassign_callback",
          callback: {
            ticketId: p.ticketId,
            customerName: p.customerName,
            subject: p.subject,
            quote: p.quote,
            startISO: p.requestedStartISO,
            agenda: p.agenda,
            customerTimeZone: p.customerTimeZone,
            shiftLabel: p.shiftLabel,
          },
        }),
      });
      const data = await res.json();
      if (!data.reassigned) throw new Error(data.error || "alert failed");
      setReassigned([...(data.notified || []), ...(data.cc || [])]);
      setStatus("pending");
    } catch (e) {
      setError(e instanceof Error ? e.message : "alert failed");
      setStatus("error");
    }
  }

  /** "2:00 PM EST (12:30 AM IST)" when the customer named another zone. */
  const dual = (iso: string) =>
    p.customerTimeZone ? `${fmtDateTime(iso, p.customerTimeZone)} (${fmtTime(iso)})` : fmtDateTime(iso);

  const choiceIsConflict = choice === p.requestedStartISO && (p.tsrFree === false || p.withinShift === false);

  if (status === "declined") {
    return (
      <div className="w-full max-w-md rounded-lg border border-[#dddbda] bg-white px-3 py-2 text-[11px] text-[#706e6b]">
        Call request on {p.ticketId} for {fmtDateTime(p.requestedStartISO)} was declined. Nothing was booked or emailed.
      </div>
    );
  }

  if (status === "booked" && booked) {
    const start = new Date(booked.startISO).getTime();
    const end = booked.endISO ? new Date(booked.endISO).getTime() : start + 30 * 60_000;
    const live = now >= start - JOIN_EARLY_MS && now <= end;
    const over = now > end;
    const minsLeft = Math.max(0, Math.round((start - now) / 60_000));
    return (
      <div className="w-full max-w-md rounded-xl border border-[#9fd3b0] bg-white shadow-sm overflow-hidden">
        <div className="bg-[#2e844a] px-3.5 py-2 text-white text-[11px] font-semibold uppercase tracking-wide">
          {booked.rescheduled ? "Call rescheduled" : "Call booked"} · {p.ticketId}
        </div>
        <div className="px-3.5 py-3 space-y-2">
          <div className="text-[15px] font-semibold text-[#181818]">
            {fmtRange(booked.startISO, booked.endISO || new Date(end).toISOString())}
          </div>
          {booked.rescheduled && booked.previousStartISO && (
            <div className="text-[11px] text-[#706e6b]">
              Was <span className="line-through">{fmtDateTime(booked.previousStartISO)}</span>
            </div>
          )}
          {booked.meetLink ? (
            live ? (
              <a
                href={booked.meetLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] px-4 py-1.5 text-[12px] font-semibold text-white animate-pulse"
              >
                ● Join meeting now
              </a>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  disabled
                  className="rounded-full bg-[#e5e5e5] px-4 py-1.5 text-[12px] font-semibold text-[#706e6b] cursor-not-allowed"
                  title={booked.meetLink}
                >
                  {over ? "Call ended" : `Join opens at ${fmtTime(new Date(start - JOIN_EARLY_MS))}`}
                </button>
                {!over && <span className="text-[10px] text-[#706e6b]">starts in {minsLeft >= 60 ? `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m` : `${minsLeft}m`}</span>}
              </div>
            )
          ) : (
            <div className="text-[11px] text-[#8c4b02]">Created without a Meet link (dry-run mode).</div>
          )}
          <div className="text-[10px] text-[#706e6b] leading-relaxed">
            Invite + confirmation email sent to {(booked.emailedTo || []).join(", ") || "nobody"}
            {booked.cc && booked.cc.length > 0 && <> · CC {booked.cc.join(", ")}</>}
            {booked.note && <span className="block text-[#8c4b02]">{booked.note}</span>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md rounded-xl border border-[#c9dfff] bg-white shadow-sm overflow-hidden">
      <div className="bg-[#0176d3] px-3.5 py-2 text-white flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide">Call request · needs your approval</span>
        <span className="text-[10px] opacity-90">{p.ticketId}</span>
      </div>
      <div className="px-3.5 py-3 space-y-2.5">
        <div className="text-[12px] text-[#3e3e3c] italic border-l-2 border-[#c9dfff] pl-2">&ldquo;{p.quote}&rdquo;</div>
        <div className="text-[12px] text-[#181818]">
          {p.customerName} wants a call at <strong>{dual(p.requestedStartISO)}</strong>
        </div>

        {p.withinShift === false && (
          <div className="rounded-md bg-[#fef1ee] border border-[#f9b9a6] px-2.5 py-2 text-[11px] text-[#8e030f] space-y-1.5">
            <div>
              <strong>Outside your shift</strong> ({p.shiftLabel}). Don&apos;t confirm an unowned slot: alert the
              manager to hand this call to an on-shift regional engineer, or offer one of your in-shift times below.
            </div>
            {reassigned ? (
              <div className="text-[#2e844a] font-semibold">
                ✓ Regional reassignment alert sent to {reassigned.join(", ") || "the manager Chat space"}.
              </div>
            ) : (
              <button
                onClick={reassign}
                disabled={status === "booking"}
                className="rounded-md bg-[#ba0517] hover:bg-[#8e030f] disabled:opacity-60 px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                Send regional reassignment alert
              </button>
            )}
          </div>
        )}

        {p.tsrFree === true && p.withinShift !== false && (
          <div className="rounded-md bg-[#ebf7ee] border border-[#9fd3b0] px-2.5 py-1.5 text-[11px] text-[#2e844a] font-semibold">
            ✓ You are free at {fmtTime(p.requestedStartISO)}
          </div>
        )}
        {p.tsrFree === false && (
          <div className="rounded-md bg-[#fef1ee] border border-[#f9b9a6] px-2.5 py-1.5 text-[11px] text-[#ba0517]">
            <strong>✕ Conflict:</strong> you are busy{" "}
            {p.conflicts.map((c) => `${fmtTime(c.startISO, undefined, false)}–${fmtTime(c.endISO)}`).join(", ")}
          </div>
        )}
        {p.tsrFree === null && (
          <div className="rounded-md bg-[#fef7e0] border border-[#f5d576] px-2.5 py-1.5 text-[11px] text-[#8c4b02]">
            Calendar not checked. {p.calendarNote}
          </div>
        )}

        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#706e6b] mb-1">
            {p.tsrFree === false ? "Suggested times (you are free)" : "Pick a time"}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {options.map((s, i) => {
              const isReq = i === 0;
              const selected = choice === s.startISO;
              const busy = isReq && (p.tsrFree === false || p.withinShift === false);
              return (
                <button
                  key={s.startISO}
                  onClick={() => setChoice(s.startISO)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    selected
                      ? busy
                        ? "bg-[#ba0517] border-[#ba0517] text-white"
                        : "bg-[#0176d3] border-[#0176d3] text-white"
                      : busy
                        ? "bg-white border-[#f9b9a6] text-[#ba0517] hover:bg-[#fef1ee]"
                        : "bg-white border-[#c9dfff] text-[#0176d3] hover:bg-[#eef4ff]"
                  }`}
                  title={dual(s.startISO)}
                >
                  {fmtTime(s.startISO, undefined, false)}
                  {p.customerTimeZone ? ` (${fmtTime(s.startISO, p.customerTimeZone)})` : ""}
                  {isReq ? (busy ? (p.withinShift === false ? " · requested (off-shift)" : " · requested (busy)") : " · requested") : ""}
                </button>
              );
            })}
          </div>
          <div className="mt-1 text-[10px] text-[#706e6b]">
            Times in IST{p.customerTimeZone ? ` (customer's ${p.customerTzLabel} in brackets)` : ""} · 30 min · Google Meet
          </div>
        </div>

        {p.agenda && p.agenda.length > 0 && (
          <div className="rounded-md bg-[#f8fafc] border border-[#e5e5e5] px-2.5 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#706e6b] mb-0.5">Invite agenda</div>
            <ol className="list-decimal pl-4 text-[11px] text-[#3e3e3c] space-y-0.5">
              {p.agenda.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ol>
            {p.caseStatusHint && <div className="mt-1 text-[10px] text-[#706e6b]">Case status: {p.caseStatusHint}</div>}
          </div>
        )}

        <div className="text-[10px] text-[#706e6b] leading-relaxed">
          On approval: Meet invite + email to {[p.customerEmail || "(no customer email)", p.tsrEmail || "(no TSR email)"].join(", ")}
          {p.cc.length > 0 && <> · CC {p.cc.join(", ")}</>}
        </div>

        {status === "error" && <div className="text-[11px] text-[#ba0517]">Booking failed: {error}</div>}

        <div className="flex items-center gap-2 pt-0.5">
          <button
            onClick={approve}
            disabled={status === "booking"}
            className="rounded-md bg-[#0176d3] hover:bg-[#014486] disabled:opacity-60 px-3 py-1.5 text-[12px] font-semibold text-white"
          >
            {status === "booking"
              ? "Booking…"
              : `${choiceIsConflict ? "Book anyway" : "Approve"} ${fmtTime(choice)} & send invite`}
          </button>
          <button
            onClick={() => setStatus("declined")}
            disabled={status === "booking"}
            className="rounded-md border border-[#dddbda] bg-white hover:bg-[#f3f3f3] px-3 py-1.5 text-[12px] font-semibold text-[#3e3e3c]"
          >
            Decline
          </button>
        </div>
      </div>
    </div>
  );
}
