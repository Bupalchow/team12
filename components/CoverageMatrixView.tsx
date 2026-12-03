"use client";

import React, { useState } from "react";
import { TRAP_COVERAGE_MATRIX } from "@/lib/trapEngine";
import { ShieldAlertIcon, UserCheckIcon } from "./Icons";

export default function CoverageMatrixView() {
  const [filter, setFilter] = useState<string>("all");

  const filtered =
    filter === "all"
      ? TRAP_COVERAGE_MATRIX
      : TRAP_COVERAGE_MATRIX.filter((r) => r.trapId === filter);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            Hackathon Deliverable
          </span>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            AI Support Trap & Data Leakage Coverage Matrix
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Complete mapping of detection logic, plain-language alerts, shield actions, and human SME routing for all 5 AI Support Traps + Client Trust Breaches.
          </p>
        </div>

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
        >
          <option value="all">All Traps (5 Traps + Data Leakage)</option>
          {TRAP_COVERAGE_MATRIX.map((row) => (
            <option key={row.trapId} value={row.trapId}>
              {row.name}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="py-3.5 px-4">Trap / Risk</th>
              <th className="py-3.5 px-4">How It Is Detected</th>
              <th className="py-3.5 px-4">Plain-Language Alert Raised</th>
              <th className="py-3.5 px-4">Shield & Guided Action</th>
              <th className="py-3.5 px-4">Verification & SME</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {filtered.map((row) => (
              <tr
                key={row.trapId}
                className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 align-top"
              >
                <td className="py-4 px-4 min-w-[180px]">
                  <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                    <ShieldAlertIcon className="w-4 h-4 text-rose-500 shrink-0" />
                    <span>{row.name}</span>
                  </div>
                  <span className="inline-block mt-1.5 text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                    {row.riskCategory}
                  </span>
                </td>
                <td className="py-4 px-4 text-slate-700 dark:text-slate-300 leading-relaxed min-w-[220px]">
                  {row.detectionLogic}
                </td>
                <td className="py-4 px-4 min-w-[200px]">
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-2.5 text-amber-900 dark:text-amber-200">
                    {row.alertRaised}
                  </div>
                </td>
                <td className="py-4 px-4 text-slate-700 dark:text-slate-300 leading-relaxed min-w-[210px]">
                  {row.shieldGuidance}
                </td>
                <td className="py-4 px-4 min-w-[170px]">
                  <div className="font-semibold text-indigo-700 dark:text-indigo-300">
                    {row.verificationTier}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                    <UserCheckIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>{row.smeOwner}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
