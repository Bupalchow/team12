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
  "rds-metrics": {
    title: "RDS PostgreSQL 16.2 Telemetry",
    subtitle: "Managed Cloud RDS • RHEL 9 • Production Pool Monitor",
    status: "Degraded (Connection Pool 99.6%)",
    metrics: [
      { label: "Active Connections", value: "498 / 500" },
      { label: "CPU Utilization", value: "74%" },
      { label: "Read IOPS", value: "4,120 /s" },
      { label: "Replication Lag", value: "18 ms" },
    ],
    logs: [
      "[10:01:12] WARN  pgbouncer[412]: pooler_wait_timeout reached for checkout_prod",
      "[10:02:04] ERROR postgres[889]: FATAL: remaining connection slots are reserved for superuser",
      "[10:05:40] INFO  rds-monitor: Auto-scaling read replica health check OK",
      "[10:08:19] WARN  pgbouncer[412]: client idle_in_transaction > 300s (142 sessions)",
    ],
  },
  "billing-traces": {
    title: "Billing PDF Microservice Traces",
    subtitle: "SaaS Billing Portal v4.2 • Render Worker Queue",
    status: "Hotfix Queued (16:00 UTC)",
    metrics: [
      { label: "Queue Depth", value: "1,240 jobs" },
      { label: "P99 Render Time", value: "31.4s (Timeout 30s)" },
      { label: "Failed Batches", value: "14" },
      { label: "Hotfix Build", value: "v4.2.19-rc2" },
    ],
    logs: [
      "[14:04:11] ERROR pdf-renderer: ContextDeadlineExceeded after 30000ms on batch #8821",
      "[14:08:22] WARN  invoice-worker: Retrying batch #8821 (attempt 3/3)",
      "[14:14:50] INFO  release-bot: Hotfix v4.2.19-rc2 passed staging smoke tests",
    ],
  },
  "iis-proxy-logs": {
    title: "Windows Server 2022 • IIS & Node.js Logs",
    subtitle: "Air-Gapped VPC • Node.js 20 LTS • Internal Artifact Mirror",
    status: "ECONNRESET on Internal Proxy",
    metrics: [
      { label: "OS / Runtime", value: "Win2022 / Node 20.11" },
      { label: "Proxy Port", value: "8443 (Internal)" },
      { label: "TLS Handshake Errors", value: "47 / min" },
      { label: "Public Internet", value: "Disabled (Air-Gapped)" },
    ],
    logs: [
      "[09:42:10] ERROR node-svc: FetchError: request to https://npm.corp.internal failed, reason: ECONNRESET",
      "[09:44:01] INFO  iis-w3svc: Worker process recycled cleanly",
      "[10:15:33] WARN  winhttp-proxy: Missing internal CA bundle in NODE_EXTRA_CA_CERTS",
    ],
  },
  "gateway-logs": {
    title: "API Gateway v3.1 & Auth Pod Logs",
    subtitle: "Orders API (/api/v3/orders) • Upstream Health",
    status: "Upstream Auth Pod Unstable",
    metrics: [
      { label: "502 Error Rate", value: "6.4%" },
      { label: "Auth Pod Restarts", value: "4 since 02:00 UTC" },
      { label: "Client Firewall Changes", value: "None (30d)" },
      { label: "Gateway Latency", value: "142 ms" },
    ],
    logs: [
      "[02:14:09] WARN  kubelet: Pod auth-svc-7f9b restarted (OOMKilled)",
      "[11:03:45] ERROR api-gw: upstream prematurely closed connection while reading response header (/api/v3/orders)",
      "[11:11:02] INFO  net-audit: Client IP range 198.51.100.0/24 handshake OK",
    ],
  },
  "sso-audit": {
    title: "SSO Identity & Credential Audit Console",
    subtitle: "ISO-27001 Compliant • SAML / OIDC Health",
    status: "Credential Rotated • Healthy",
    metrics: [
      { label: "SSO Success Rate", value: "99.98%" },
      { label: "Credential Rotation", value: "Completed" },
      { label: "Active SAML Sessions", value: "12,480" },
      { label: "Compliance Gate", value: "Strict NDA" },
    ],
    logs: [
      "[14:50:12] INFO  iam-rotator: Staging secret rotated and purged from prod config",
      "[15:02:00] INFO  oidc-gw: Login success rate normalized to 99.98%",
      "[15:05:19] INFO  audit-log: ISO-27001 post-incident verification passed",
    ],
  },
  "portal-deployments": {
    title: "Web Portal v5.0 Deployment Tracker",
    subtitle: "Tenant Rollout • CSV Export Service",
    status: "Deployed & Verified",
    metrics: [
      { label: "Release Version", value: "v5.0.4" },
      { label: "Deploy Time", value: "12:30 UTC" },
      { label: "Smoke Tests", value: "18 / 18 Passed" },
      { label: "Export Latency", value: "1.2s" },
    ],
    logs: [
      "[12:30:04] INFO  deploy-bot: Rolled out v5.0.4 to tenant CloudRetail",
      "[12:32:18] INFO  smoke-runner: CSV export test passed (200 OK, 42KB)",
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
