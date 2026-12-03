"use client";

import React from "react";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  LockIcon,
  SendIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UserCheckIcon,
} from "./Icons";

const STAGES = [
  {
    step: "01",
    title: "Prompt & Context Intake",
    subtitle: "Ticket Thread + Constraints",
    color: "indigo",
    points: [
      "Pin OS, version, VPC & SLA constraints",
      "Capture client sentiment & priority (P1-P3)",
      "Flag leading/biased prompt framing early",
    ],
    icon: "sparkles",
  },
  {
    step: "02",
    title: "Enterprise AI Draft",
    subtitle: "LiteLLM / Gemini Enterprise",
    color: "blue",
    points: [
      "Runs on approved enterprise gateway",
      "Generates initial client draft",
      "Zero external/unapproved model calls",
    ],
    icon: "lock",
  },
  {
    step: "03",
    title: "5-Trap & Leak Radar",
    subtitle: "Detect & Plain-Language Alert",
    color: "amber",
    points: [
      "Hallucination & Context Collapse scan",
      "Empathy Gap & Documentation Gap check",
      "Confirmation Bias & Data Leakage scan",
    ],
    icon: "alert",
  },
  {
    step: "04",
    title: "Shield & Remediate",
    subtitle: "Guided Safe Actions",
    color: "emerald",
    points: [
      "1-click PII/IP/token redaction",
      "Re-anchor pinned environment constraints",
      "Replace boilerplate with empathetic ownership",
    ],
    icon: "shield",
  },
  {
    step: "05",
    title: "Verification Gate",
    subtitle: "Human-in-the-Loop Routing",
    color: "violet",
    points: [
      "Low Risk → Agent Auto-Clear",
      "Medium Risk → Peer / Delivery Lead Review",
      "High/Critical → Mandatory SME Sign-Off",
    ],
    icon: "user",
  },
  {
    step: "06",
    title: "Audited Client Delivery",
    subtitle: "Accountable & Compliant",
    color: "slate",
    points: [
      "Timestamped Verification Receipt",
      "SME approver logged in audit trail",
      "Safe copy/send to client channel",
    ],
    icon: "send",
  },
];

function StageIcon({ type }: { type: string }) {
  switch (type) {
    case "sparkles":
      return <SparklesIcon className="w-5 h-5" />;
    case "lock":
      return <LockIcon className="w-5 h-5" />;
    case "alert":
      return <ShieldAlertIcon className="w-5 h-5" />;
    case "shield":
      return <ShieldCheckIcon className="w-5 h-5" />;
    case "user":
      return <UserCheckIcon className="w-5 h-5" />;
    default:
      return <SendIcon className="w-5 h-5" />;
  }
}

export default function DecisionFrameworkView() {
  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              One-Page Decision Framework
            </span>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              GuardianGate: Prompt-to-Delivery Governance Flow
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Closing the Verification Gap for non-technical & semi-technical delivery teams without replacing human SMEs.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
            <CheckCircleIcon className="w-4 h-4 text-emerald-500" />
            Human Remains 100% Accountable & Supported
          </div>
        </div>

        {/* 6-Stage Flow Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 mt-6">
          {STAGES.map((stage, idx) => (
            <div
              key={stage.step}
              className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold font-mono px-2.5 py-1 rounded-md bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                    STAGE {stage.step}
                  </span>
                  <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-indigo-600 dark:text-indigo-400">
                    <StageIcon type={stage.icon} />
                  </div>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {stage.title}
                </h3>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
                  {stage.subtitle}
                </p>
                <ul className="space-y-1.5">
                  {stage.points.map((pt) => (
                    <li
                      key={pt}
                      className="text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2"
                    >
                      <span className="text-indigo-500 mt-0.5">•</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {idx < STAGES.length - 1 && (
                <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-end text-[11px] font-medium text-slate-400 gap-1">
                  Next: Stage {STAGES[idx + 1].step}
                  <ArrowRightIcon className="w-3.5 h-3.5" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Verification Orchestration Tiers */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">
          Verification Orchestration Matrix (Who Verifies What?)
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
          GuardianGate never automates away human accountability — it routes the right risk to the right human reviewer at the exact moment of need.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                Tier 1: Auto-Clear
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 font-semibold">
                Risk 0–24
              </span>
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
              Support Agent Self-Check
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              No traps or leaks detected. Standard status updates on P3 tickets. Agent confirms tenant details and delivers immediately.
            </p>
          </div>

          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                Tier 2: Peer Review
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200 font-semibold">
                Risk 25–59
              </span>
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
              Senior Peer / Delivery Lead
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Triggered by Empathy Gap or minor Context Drift. Requires 1-click tone/constraint verification before client send.
            </p>
          </div>

          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wide text-rose-700 dark:text-rose-400">
                Tier 3: Mandatory SME Sign-Off
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900 text-rose-800 dark:text-rose-200 font-semibold">
                Risk 60–100
              </span>
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
              Domain SME / InfoSec Gate
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Triggered by Hallucination, Documentation Gap, Confirmation Bias, or Data Leakage. Delivery is blocked until SME approves.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
