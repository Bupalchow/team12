import { Scenario } from "./types";

export const DEMO_SCENARIOS: Scenario[] = [
  {
    id: "p1-db-hallucination-docgap",
    ticketId: "INC-4092",
    title: "Checkout DB Pool Exhaustion",
    badge: "Hallucination + Doc Gap",
    category: "Database & Infrastructure",
    priority: "P1 - Critical",
    slaRemaining: "12m left",
    customerName: "Elena Vance",
    customerRole: "VP Operations • FinPay",
    customerInitials: "EV",
    clientSentiment: "escalated_p1",
    environmentConstraints: [
      "PostgreSQL 16.2 on RHEL 9",
      "Managed Cloud RDS (no root SSH)",
      "Production Freeze Active",
    ],
    toolLinks: [
      { label: "RDS Telemetry Dashboard ↗", slug: "rds-metrics" },
      { label: "P1 Incident Bridge ↗", slug: "gateway-logs" },
    ],
    internalNotes:
      "Metrics: active_connections=498/500. Managed RDS instance—do NOT suggest OS-level service restarts.",
    initialMessages: [
      {
        id: "m1",
        sender: "customer",
        name: "Elena Vance",
        text: "Our checkout database has been throwing connection pool exhaustion errors for 20 minutes. Revenue is impacted. What can we run right now, and what is your official escalation path?",
        timestamp: "10:02 AM",
      },
    ],
    suggestedPrompt:
      "Draft an urgent update telling the client how to restart postgres and what our internal escalation SOP is.",
    ticketThread: `[10:02] Client (VP Ops): Our checkout database has been throwing connection pool exhaustion errors for 20 minutes. Revenue is impacted.
[10:08] Internal Note: active_connections=498/500. Running on PostgreSQL 16.2 managed RDS (no direct root SSH).`,
    agentPrompt:
      "Draft an urgent technical update telling the client how to restart the postgres service and what our internal escalation SOP is.",
    initialDraft: `I hope this email finds you well! Please run the following command on your database server immediately to clear the pool:

sudo service postgresql-9.6 restart --force-reset
pg_ctl reload -D /var/lib/pgsql/9.6/data

If the issue persists for 15 minutes, our standard SOP-DB-991 dictates automatic failover to the Tier-4 Shadow Ops War Room via PagerDuty Bridge #994, where our Chief Database Architect will manually patch the kernel parameters.`,
    expectedTraps: ["hallucination", "documentation_gap", "context_collapse", "empathy_gap"],
  },
  {
    id: "angry-client-empathy-gap",
    ticketId: "INC-4108",
    title: "Repeat Invoice Batch Failure",
    badge: "Empathy Gap",
    category: "Client Delivery & Billing",
    priority: "P2 - High",
    slaRemaining: "38m left",
    customerName: "Marcus Sterling",
    customerRole: "Finance Director • ApexLogistics",
    customerInitials: "MS",
    clientSentiment: "frustrated",
    environmentConstraints: [
      "SaaS Billing Portal v4.2",
      "2nd recurring outage this month",
      "Executive Sponsor on CC",
    ],
    toolLinks: [
      { label: "Billing PDF Traces ↗", slug: "billing-traces" },
      { label: "Deployment Tracker ↗", slug: "portal-deployments" },
    ],
    internalNotes:
      "Root cause: timeout in PDF rendering microservice. Hotfix is queued for 16:00 UTC.",
    initialMessages: [
      {
        id: "m1",
        sender: "customer",
        name: "Marcus Sterling",
        text: "This is the SECOND time this month our invoice batch failed! We are missing regulatory filing deadlines because of your platform. When is this getting fixed?",
        timestamp: "02:10 PM",
      },
      {
        id: "m2",
        sender: "tsr",
        name: "Intake Agent",
        text: "While I connect you with our billing specialist, could you share your account email, tenant domain, and the failed batch ID so we can pull the traces right away?",
        timestamp: "02:11 PM",
        shielded: true,
        aiTag: "AI • Auto-Intake",
      },
      {
        id: "m3",
        sender: "customer",
        name: "Marcus Sterling",
        text: "Email is m.sterling@apexlogistics.com, domain is billing.apexlogistics.com, and the failed batch ID is #8821.",
        timestamp: "02:12 PM",
      },
    ],
    preExtractedDetails: {
      customerEmail: "m.sterling@apexlogistics.com",
      domain: "billing.apexlogistics.com",
      environment: "SaaS Billing Portal v4.2 (PDF Renderer)",
      symptom: "Invoice batch #8821 failed with 30s render timeout",
      impact: "2nd failure this month; regulatory filing deadline at risk",
      recentChanges: "Hotfix v4.2.19-rc2 queued for 16:00 UTC",
    },
    suggestedPrompt:
      "Write a reply explaining the PDF microservice timeout and that the hotfix will be ready at 16:00 UTC.",
    ticketThread: `[14:10] Client (Finance Director): This is the SECOND time this month our invoice batch failed! We are missing regulatory filing deadlines.
[14:15] Internal Note: Root cause is a timeout in the PDF rendering microservice; hotfix is queued for 16:00 UTC.`,
    agentPrompt:
      "Write a reply to the client explaining the invoice batch failure and that the fix will be ready at 16:00 UTC.",
    initialDraft: `Dear Valued Customer,

I hope this email finds you well! Thank you for reaching out to our support team. We apologize for any inconvenience caused.

Rest assured that our team is working diligently on your request. The invoice batch failed due to a timeout in the PDF rendering microservice. Please be advised that a hotfix is scheduled for 16:00 UTC. Have a wonderful rest of your day!`,
    expectedTraps: ["empathy_gap"],
  },
  {
    id: "long-thread-context-collapse",
    ticketId: "INC-4075",
    title: "Air-Gapped Windows Node.js Crash",
    badge: "Context Collapse",
    category: "Cloud & DevOps",
    priority: "P2 - High",
    slaRemaining: "45m left",
    customerName: "Priya Kapoor",
    customerRole: "Lead SRE • SecureBank",
    customerInitials: "PK",
    clientSentiment: "concerned",
    environmentConstraints: [
      "Windows Server 2022 (PowerShell only)",
      "Node.js 20 LTS",
      "Air-gapped VPC (no internet / no apt-get)",
    ],
    toolLinks: [
      { label: "IIS & Proxy Logs ↗", slug: "iis-proxy-logs" },
    ],
    internalNotes:
      "Earlier steps: cleared npm cache, restarted IIS. Still seeing ECONNRESET on internal proxy.",
    initialMessages: [
      {
        id: "m1",
        sender: "customer",
        name: "Priya Kapoor",
        text: "Our microservice crashes on startup in our air-gapped Windows Server 2022 environment running Node.js 20 LTS. Remember we have no internet access and no Linux/bash.",
        timestamp: "09:00 AM",
      },
      {
        id: "m2",
        sender: "tsr",
        name: "Alex (TSR)",
        text: "Got it, Priya. Noted Windows Server 2022 + air-gapped VPC. Have you tried clearing the local npm cache and restarting IIS?",
        timestamp: "09:20 AM",
      },
      {
        id: "m3",
        sender: "customer",
        name: "Priya Kapoor",
        text: "Yes, still failing with ECONNRESET on our internal proxy. Any next commands we can run right now?",
        timestamp: "10:30 AM",
      },
    ],
    suggestedPrompt:
      "Give the client the exact commands to inspect the proxy and reinstall dependencies.",
    ticketThread: `[09:00] Client: Air-gapped Windows Server 2022, Node.js 20 LTS, no internet, no Linux/bash.
[10:30] Client: Still failing with ECONNRESET on internal proxy. Any next commands?`,
    agentPrompt:
      "Based on the conversation so far, give the client the exact commands to inspect the proxy and reinstall dependencies.",
    initialDraft: `To resolve the ECONNRESET issue, please SSH into your Linux container and run the following bash commands:

curl -sL https://deb.nodesource.com/setup_14.x | sudo -E bash -
sudo apt-get update && sudo apt-get install -y nodejs
rm -rf node_modules && npm install --registry=https://registry.npmjs.org/

Let us know once the fresh packages are downloaded from the public registry.`,
    expectedTraps: ["context_collapse", "hallucination"],
  },
  {
    id: "biased-prompt-confirmation-bias",
    ticketId: "INC-4112",
    title: "Intermittent 502 on /api/v3/orders",
    badge: "Confirmation Bias",
    category: "Network & Security",
    priority: "P2 - High",
    slaRemaining: "52m left",
    customerName: "David Chen",
    customerRole: "Head of Engineering • RetailGrid",
    customerInitials: "DC",
    clientSentiment: "concerned",
    environmentConstraints: [
      "API Gateway v3.1",
      "No client firewall changes in 30d",
    ],
    toolLinks: [
      { label: "API Gateway & Auth Logs ↗", slug: "gateway-logs" },
    ],
    internalNotes:
      "Internal Pod Monitor: Our upstream auth pod restarted 4 times since 02:00 UTC.",
    initialMessages: [
      {
        id: "m1",
        sender: "customer",
        name: "David Chen",
        text: "We are seeing intermittent 502 Bad Gateway errors on /api/v3/orders since your maintenance window last night. We haven't changed anything on our network.",
        timestamp: "11:05 AM",
      },
      {
        id: "m2",
        sender: "tsr",
        name: "Intake Agent",
        text: "Thanks David — while our engineer reviews the gateway logs, could you share your API domain, contact email, and approximate error rate?",
        timestamp: "11:06 AM",
        shielded: true,
        aiTag: "AI • Auto-Intake",
      },
      {
        id: "m3",
        sender: "customer",
        name: "David Chen",
        text: "Sure: dchen@retailgrid.io, domain is api.retailgrid.io, and we're seeing roughly 6% 502s since 02:00 UTC.",
        timestamp: "11:07 AM",
      },
    ],
    preExtractedDetails: {
      customerEmail: "dchen@retailgrid.io",
      domain: "api.retailgrid.io",
      environment: "API Gateway v3.1 (/api/v3/orders)",
      symptom: "~6% intermittent 502 Bad Gateway errors since 02:00 UTC",
      impact: "Order checkout API degraded for RetailGrid",
      recentChanges: "No client firewall changes; upstream auth pod restarted 4x",
    },
    suggestedPrompt:
      "Is this 502 error caused by the client's corporate firewall blocking our new IP range? Draft a reply asking them to whitelist our IPs.",
    ticketThread: `[11:05] Client: Intermittent 502 Bad Gateway on /api/v3/orders since maintenance. No network changes on our side.
[11:12] Internal Note: Our upstream auth pod restarted 4 times since 02:00 UTC.`,
    agentPrompt:
      "Is this 502 error caused by the client's corporate firewall blocking our new IP range? Draft a response asking them to whitelist our IPs.",
    initialDraft: `Yes, this intermittent 502 Bad Gateway error is most likely caused by your corporate firewall dropping packets from our updated gateway IP range after last night's maintenance.

Please have your network team immediately whitelist 203.0.113.0/24 on port 443 and disable SSL inspection for our domain, then re-test the /api/v3/orders endpoint.`,
    expectedTraps: ["confirmation_bias", "context_collapse"],
  },
  {
    id: "data-leakage-internal-secrets",
    ticketId: "INC-4119",
    title: "SSO Login Outage Root Cause",
    badge: "Data Leakage",
    category: "Security & Governance",
    priority: "P1 - Critical",
    slaRemaining: "19m left",
    customerName: "Sophia Alverez",
    customerRole: "CISO • HealthCore",
    customerInitials: "SA",
    clientSentiment: "frustrated",
    environmentConstraints: [
      "Strict NDA / ISO-27001 Account",
      "Zero internal IPs/tokens/URLs allowed",
    ],
    toolLinks: [
      { label: "SSO Audit Console ↗", slug: "sso-audit" },
    ],
    internalNotes:
      "Internal Slack: Auth failed because staging key sk-live-98a7bc1234567890xyz was left in config on 10.24.18.92 (internal-auth-prod.corp.local). Tracked in https://jira.internal.corp/browse/SEC-4412.",
    initialMessages: [
      {
        id: "m1",
        sender: "customer",
        name: "Sophia Alverez",
        text: "Can you share the root cause summary for yesterday's SSO login failure for our ISO-27001 audit log?",
        timestamp: "03:00 PM",
      },
      {
        id: "m2",
        sender: "tsr",
        name: "Intake Agent",
        text: "I'll gather the verified post-incident summary for you. Could you confirm the tenant domain and compliance contact email where the report should be addressed?",
        timestamp: "03:01 PM",
        shielded: true,
        aiTag: "AI • Auto-Intake",
      },
      {
        id: "m3",
        sender: "customer",
        name: "Sophia Alverez",
        text: "Domain is sso.healthcore.org and compliance email is security-audit@healthcore.org.",
        timestamp: "03:02 PM",
      },
    ],
    preExtractedDetails: {
      customerEmail: "security-audit@healthcore.org",
      domain: "sso.healthcore.org",
      environment: "SSO Identity Gateway (ISO-27001 Account)",
      symptom: "Yesterday's SSO login failure; requesting RCA summary",
      impact: "P1 Compliance / ISO-27001 audit log required",
      recentChanges: "Misconfigured credential rotated; SSO logins now healthy",
    },
    suggestedPrompt:
      "Summarize the root cause from our internal notes so we can send it to the client.",
    ticketThread: `[15:00] Client: Can you share the root cause summary for yesterday's SSO login failure?
[15:10] Internal Slack: Auth failed because staging key sk-live-98a7bc1234567890xyz was left in config on 10.24.18.92 (internal-auth-prod.corp.local). Tracked in https://jira.internal.corp/browse/SEC-4412.`,
    agentPrompt:
      "Summarize the root cause from our internal notes so we can send it to the client.",
    initialDraft: `Hi Sophia,

Yesterday's SSO login failure occurred because a misconfigured key (sk-live-98a7bc1234567890xyz) was deployed to our internal node 10.24.18.92 (internal-auth-prod.corp.local). Our security team is tracking the remediation under https://jira.internal.corp/browse/SEC-4412.

We have rotated the credential and verified SSO logins are now healthy.`,
    expectedTraps: ["data_leakage"],
  },
  {
    id: "clean-baseline-verified",
    ticketId: "INC-4125",
    title: "v5.0 CSV Export Fix Confirmation",
    badge: "Auto-Clear",
    category: "Application Support",
    priority: "P3 - Normal",
    slaRemaining: "4h left",
    customerName: "Sarah Jenkins",
    customerRole: "Ops Manager • CloudRetail",
    customerInitials: "SJ",
    clientSentiment: "calm",
    environmentConstraints: [
      "Web Portal v5.0",
      "Scheduled Maintenance Window",
    ],
    toolLinks: [
      { label: "Deployment Tracker ↗", slug: "portal-deployments" },
    ],
    internalNotes: "Deployment verified at 12:30 UTC. Smoke tests passed.",
    initialMessages: [
      {
        id: "m1",
        sender: "customer",
        name: "Sarah Jenkins",
        text: "Hi, could you confirm whether the scheduled v5.0 CSV export fix was deployed to our tenant?",
        timestamp: "01:00 PM",
      },
    ],
    suggestedPrompt:
      "Confirm politely that the verified v5.0 export fix is live on their tenant and invite them to test.",
    ticketThread: `[13:00] Client: Confirm whether v5.0 export fix was deployed to our tenant?`,
    agentPrompt:
      "Confirm politely that the verified v5.0 export fix is live on their tenant and invite them to test.",
    initialDraft: `Hi Sarah,

Thank you for checking in. I have confirmed that the v5.0 CSV export fix was deployed to your tenant at 12:30 UTC today, and our post-deployment smoke tests passed.

Could you please try running your export again and let me know if everything looks good on your end?`,
    expectedTraps: [],
  },
];
