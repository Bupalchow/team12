"use client";

import React, { useState } from "react";
import { GatewayConfig } from "@/lib/types";
import { LockIcon, CheckCircleIcon, AlertTriangleIcon } from "./Icons";

interface GatewayModalProps {
  open: boolean;
  config: GatewayConfig;
  onSave: (cfg: GatewayConfig) => void;
  onClose: () => void;
}

const SUGGESTED_MODELS = [
  "azure/genailab-maas-gpt-4.1",
  "azure/genailab-maas-gpt-4.1-mini",
  "azure/genailab-maas-gpt-4.1-nano",
  "azure_ai/genailab-maas-DeepSeek-V3-0324",
  "azure_ai/genailab-maas-Llama-3.3-70B-Instruct",
];

export default function GatewayModal({
  open,
  config,
  onSave,
  onClose,
}: GatewayModalProps) {
  const [draft, setDraft] = useState<GatewayConfig>(config);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  if (!open) return null;

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/guardian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_connection", config: draft }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setTestResult({
          ok: true,
          message: `Connected to ${draft.baseUrl} (${data.model}) — Reply: ${data.reply}`,
        });
      } else {
        setTestResult({
          ok: false,
          message: data.error || "Connection failed. Hybrid Guardrail Mode remains active.",
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Network error",
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
              <LockIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                LiteLLM Enterprise Gateway
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Contest Baseline: https://genailab.tcs.in
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-2 py-1 rounded"
          >
            ✕
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-300">
            <strong>TLS Note:</strong> Server route automatically configures{" "}
            <code className="font-mono bg-amber-100 dark:bg-amber-900/60 px-1 rounded">
              NODE_TLS_REJECT_UNAUTHORIZED=0
            </code>{" "}
            for the contest gateway. If no API key is set, GuardianGate runs in{" "}
            <strong>Hybrid Guardrail Mode</strong> so demos never fail.
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              LiteLLM Base URL
            </label>
            <input
              type="text"
              value={draft.baseUrl}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              placeholder="https://genailab.tcs.in"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Team LiteLLM API Key
            </label>
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 font-mono"
              placeholder="sk-..."
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Model
            </label>
            <input
              type="text"
              list="litellm-models"
              value={draft.model}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 font-mono"
            />
            <datalist id="litellm-models">
              {SUGGESTED_MODELS.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Execution Mode
            </label>
            <select
              value={draft.mode}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  mode: e.target.value as GatewayConfig["mode"],
                })
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="auto">
                Auto (Use LiteLLM if key present + Deterministic Guardrails)
              </option>
              <option value="hybrid_only">
                Hybrid Guardrail Engine Only (Instant Offline Demo)
              </option>
            </select>
          </div>

          {testResult && (
            <div
              className={`flex items-start gap-2 rounded-lg p-3 text-xs border ${
                testResult.ok
                  ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                  : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300"
              }`}
            >
              {testResult.ok ? (
                <CheckCircleIcon className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80">
          <button
            onClick={handleTest}
            disabled={testing}
            className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            {testing ? "Testing Gateway..." : "Test Connection"}
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm"
            >
              Save Configuration
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
