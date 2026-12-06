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
    subtitle: "Gemini 3.5 Flash-Lite",
    color: "blue",
    points: [
      "Runs directly on Google Gemini Flash-Lite",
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
    <div className="space-y-6">
      <div className="rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-[#e5e5e5]">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0176d3]">
              One-Page Decision Framework
            </span>
            <h2 className="text-xl font-bold text-[#181818] mt-1">
              GuardianGate: Prompt-to-Delivery Governance Flow
            </h2>
            <p className="text-xs text-[#706e6b] mt-1">
              Closing the Verification Gap for non-technical &amp; semi-technical delivery teams without replacing human SMEs.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded border border-[#b7e1c2] bg-[#ebf7ee] text-[#2e844a]">
            <CheckCircleIcon className="w-4 h-4 text-[#2e844a]" />
            Human Remains 100% Accountable &amp; Supported
          </div>
        </div>

        {/* 6-Stage Flow Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-5">
          {STAGES.map((stage, idx) => (
            <div
              key={stage.step}
              className="relative rounded-lg border border-[#dddbda] bg-[#fafaf9] p-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-bold font-mono px-2.5 py-1 rounded bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3]">
                    STAGE {stage.step}
                  </span>
                  <div className="p-2 rounded bg-white border border-[#dddbda] text-[#0176d3]">
                    <StageIcon type={stage.icon} />
                  </div>
                </div>
                <h3 className="text-sm font-bold text-[#181818]">
                  {stage.title}
                </h3>
                <p className="text-[11px] font-medium text-[#706e6b] mb-3">
                  {stage.subtitle}
                </p>
                <ul className="space-y-1.5">
                  {stage.points.map((pt) => (
                    <li
                      key={pt}
                      className="text-xs text-[#3e3e3c] flex items-start gap-2"
                    >
                      <span className="text-[#0176d3] mt-0.5">•</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {idx < STAGES.length - 1 && (
                <div className="mt-4 pt-2.5 border-t border-[#ecebea] flex items-center justify-end text-[11px] font-medium text-[#706e6b] gap-1">
                  Next: Stage {STAGES[idx + 1].step}
                  <ArrowRightIcon className="w-3.5 h-3.5" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Verification Orchestration Tiers */}
      <div className="rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white p-6 shadow-sm">
        <h3 className="text-base font-bold text-[#181818] mb-1">
          Verification Orchestration Matrix (Who Verifies What?)
        </h3>
        <p className="text-xs text-[#706e6b] mb-4">
          GuardianGate never automates away human accountability — it routes the right risk to the right human reviewer at the exact moment of need.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-lg border border-[#b7e1c2] bg-[#ebf7ee]/60 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[#2e844a]">
                Tier 1: Auto-Clear
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-[#b7e1c2] text-[#2e844a] font-semibold">
                Risk 0–24
              </span>
            </div>
            <p className="text-xs font-bold text-[#181818] mb-1">
              Support Agent Self-Check
            </p>
            <p className="text-xs text-[#3e3e3c] leading-relaxed">
              No traps or leaks detected. Standard status updates on P3 tickets. Agent confirms tenant details and delivers immediately.
            </p>
          </div>

          <div className="rounded-lg border border-[#f5d576] bg-[#fef7e0]/70 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[#8c6800]">
                Tier 2: Peer Review
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-[#f5d576] text-[#8c6800] font-semibold">
                Risk 25–59
              </span>
            </div>
            <p className="text-xs font-bold text-[#181818] mb-1">
              Senior Peer / Delivery Lead
            </p>
            <p className="text-xs text-[#3e3e3c] leading-relaxed">
              Triggered by Empathy Gap or minor Context Drift. Requires 1-click tone/constraint verification before client send.
            </p>
          </div>

          <div className="rounded-lg border border-red-200 bg-red-50/70 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-red-700">
                Tier 3: Mandatory SME Sign-Off
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-red-200 text-red-700 font-semibold">
                Risk 60–100
              </span>
            </div>
            <p className="text-xs font-bold text-[#181818] mb-1">
              Domain SME / InfoSec Gate
            </p>
            <p className="text-xs text-[#3e3e3c] leading-relaxed">
              Triggered by Hallucination, Documentation Gap, Confirmation Bias, or Data Leakage. Delivery is blocked until SME approves.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
