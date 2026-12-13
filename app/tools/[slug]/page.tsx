import Link from "next/link";
import React, { Suspense } from "react";

const TOOL_CONTENT: Record<
  string,
  {
    title: string;
    subtitle: string;
    status: string;
    metrics: { label: string; value: string }[];
    logs: string[];
  }
> = {
  "gcs-telemetry": {
    title: "GCS Bucket Telemetry & Policy Inspector",
    subtitle: "storage.googleapis.com • UBLA & Bucket Lock State",
    status: "Policy Enforced",
    metrics: [
      { label: "UBLA State", value: "Enabled (Locked 142d)" },
      { label: "Public Access Prevention", value: "Enforced" },
      { label: "Bucket Lock WORM", value: "isLocked: true" },
      { label: "400 / 403 Errors", value: "Active on Legacy Client" },
    ],
    logs: [
      "[10:02:04] ERROR storage.googleapis.com: 400 InvalidArgument — Cannot insert legacy ACL for an object when uniform bucket-level access is enabled.",
      "[10:04:11] INFO  iam-config: uniformBucketLevelAccess.lockedTime = 2026-07-17T00:00:00Z (permanent >90d).",
      "[10:10:22] ERROR storage.googleapis.com: 403 retentionPolicyNotMet — Object subject to locked retention policy.",
    ],
  },
  "gateway-logs": {
    title: "Google Cloud Audit Logs (Cloud Storage)",
    subtitle: "protoPayload • IAM, UBLA & VPC-SC Diagnostics",
    status: "Audit Stream Active",
    metrics: [
      { label: "Service", value: "storage.googleapis.com" },
      { label: "400 ACL Rejects", value: "100% on predefinedAcl" },
      { label: "VPC-SC Violations", value: "Dataflow SA Outside Perimeter" },
      { label: "Client Firewall", value: "No Drops Observed" },
    ],
    logs: [
      "[10:01:44] WARN  cloudaudit: protoPayload.status.message = Cannot insert legacy ACL when uniform bucket-level access is enabled.",
      "[10:18:09] ERROR cloudaudit: VpcServiceControlAuditMetadata — vpcServiceControlsUniqueIdentifier blocked Dataflow SA.",
      "[10:19:30] INFO  cloud-storage: Verified public documentation at https://cloud.google.com/storage/docs/uniform-bucket-level-access",
    ],
  },
};

async function ToolContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ ticket?: string }>;
}) {
  const { slug } = await params;
  const { ticket } = await searchParams;
  const tool = TOOL_CONTENT[slug] || {
    title: `Service Tool: ${slug}`,
    subtitle: "Operational Diagnostics & Logs",
    status: "Connected",
    metrics: [
      { label: "Ticket", value: ticket || "Active" },
      { label: "Health", value: "Operational" },
    ],
    logs: ["[INFO] Diagnostic stream connected for active support case."],
  };

  return (
    <div className="min-h-screen bg-[#f3f3f3] text-[#181818] p-6">
      <div className="max-w-4xl mx-auto rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e5e5e5] flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0176d3]">
              Internal Support Tool {ticket ? `• ${ticket}` : ""}
            </div>
            <h1 className="text-lg font-bold text-[#181818] mt-0.5">
              {tool.title}
            </h1>
            <p className="text-xs text-[#706e6b]">{tool.subtitle}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold px-2.5 py-1 rounded bg-[#eef4ff] border border-[#c9dfff] text-[#0176d3]">
              {tool.status}
            </span>
            <Link
              href="/"
              className="px-3 py-1.5 rounded border border-[#dddbda] bg-white hover:bg-[#f3f3f3] text-xs font-semibold text-[#0176d3]"
            >
              ← Service Console
            </Link>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {tool.metrics.map((m) => (
              <div
                key={m.label}
                className="rounded border border-[#dddbda] bg-[#fafaf9] p-3"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#706e6b]">
                  {m.label}
                </div>
                <div className="text-sm font-bold text-[#181818] mt-1">
                  {m.value}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#706e6b]">
              Live Diagnostic Logs
            </h2>
            <div className="rounded border border-[#dddbda] bg-[#181818] text-[#e6edf3] p-4 font-mono text-xs space-y-1.5 overflow-x-auto">
              {tool.logs.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ToolPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ ticket?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f3f3f3] flex items-center justify-center text-xs text-[#706e6b]">
          Loading diagnostic tool...
        </div>
      }
    >
      <ToolContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
