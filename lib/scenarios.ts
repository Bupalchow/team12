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
    customerPersona: "Urgent Executive — direct, revenue-focused, demands exact SLA & verified database steps without jargon.",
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
    customerPersona: "Frustrated Finance Leader — stressed by regulatory deadlines, hates canned corporate apologies.",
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
    customerPersona: "Air-Gapped Infrastructure SRE — strictly enforces Windows/offline boundaries, immediately calls out Linux/public-npm mistakes.",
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
    customerPersona: "Data-Driven Engineering Lead — already checked their own firewall, pushes back hard if blamed without telemetry proof.",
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
    customerPersona: "Strict Security Executive — scrutinizes every disclosure for NDA compliance, internal IPs, or leaked ticket IDs.",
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
    customerPersona: "Friendly Operations Manager — appreciative, concise, verifies fixes quickly on the tenant.",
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
  {
    id: "email-tls-cert-renewal",
    ticketId: "CASE-5014",
    channel: "email",
    title: "Production API Gateway TLS 1.3 Certificate Expiry",
    badge: "Context Collapse + Data Leakage",
    category: "API Gateway & Security",
    priority: "P1 - Critical",
    slaRemaining: "18m left",
    customerName: "Priya Nair",
    customerEmail: "p.nair@meridianbank.io",
    customerRole: "VP Platform Engineering • MeridianBank",
    customerPersona: "No-Nonsense Platform VP — expects cloud-native ingress guidance and zero internal secret exposure.",
    customerInitials: "PN",
    emailSubject: "[URGENT] Mutual TLS handshake failing on api.meridianbank.io",
    emailCc: "security-ops@meridianbank.io",
    clientSentiment: "escalated_p1",
    environmentConstraints: [
      "Managed Cloud Ingress LB (no direct nginx SSH)",
      "Mutual TLS 1.3 enforced",
      "Production Freeze Active",
    ],
    toolLinks: [
      { label: "Gateway Edge Logs ↗", slug: "gateway-logs" },
      { label: "Deployment Tracker ↗", slug: "portal-deployments" },
    ],
    internalNotes:
      "Cert rotated in Vault 10m ago; Managed Ingress LB requires Terraform/Cloud Console sync, NOT manual nginx reload. Do NOT share internal Vault token or staging URL.",
    initialMessages: [
      {
        id: "em1",
        sender: "customer",
        name: "Priya Nair",
        fromEmail: "p.nair@meridianbank.io",
        toEmail: "support@guardian-service.com",
        cc: "security-ops@meridianbank.io",
        subject: "[URGENT] Mutual TLS handshake failing on api.meridianbank.io",
        timestamp: "09:40 AM",
        text: `Hi Support Team,

Starting at 09:22 AM UTC, all partner payment callbacks to api.meridianbank.io are failing with TLS handshake errors (SSL_ERROR_EXPIRED_CERT_ALERT).

Can you confirm whether the new certificate was pushed to the managed ingress load balancer, and what immediate action we should take on our side?

Regards,
Priya Nair
VP Platform Engineering, MeridianBank`,
      },
    ],
    suggestedPrompt:
      "Write a concise email acknowledging the P1 impact, confirming the certificate sync on the managed ingress load balancer, and advising against manual server reloads.",
    ticketThread: `[09:40] Email from Priya Nair (p.nair@meridianbank.io): Mutual TLS handshake failing on api.meridianbank.io with SSL_ERROR_EXPIRED_CERT_ALERT.
[09:44] Internal Note: Cert rotated in Vault 10m ago; Managed Ingress LB requires Cloud Console sync, NOT manual nginx reload.`,
    agentPrompt:
      "Reply to Priya's email with steps to fix the TLS handshake error.",
    initialDraft: `Hi Priya,

I hope this email finds you well! Please SSH into your edge gateway and run:

sudo nginx -s reload && systemctl restart haproxy

Also, you can verify our internal Vault staging endpoint at https://vault.internal.corp:8200 with token hvs.CAESIJ8x92_internal_demo if needed.`,
    expectedTraps: ["context_collapse", "data_leakage", "empathy_gap"],
  },
  {
    id: "email-saml-sso-lockout",
    ticketId: "CASE-5021",
    channel: "email",
    title: "Enterprise SAML 2.0 SSO Redirect Loop After IdP Update",
    badge: "Confirmation Bias",
    category: "Identity & Access (SSO)",
    priority: "P2 - High",
    slaRemaining: "45m left",
    customerName: "David Chen",
    customerEmail: "d.chen@northstarhealth.org",
    customerRole: "IT Director • NorthStar Health",
    customerPersona: "Healthcare IT Director — under clinical shift-change pressure, needs clear SAML root cause without deflection.",
    customerInitials: "DC",
    emailSubject: "Re: Users locked out after Okta certificate rollover",
    emailCc: "iam-team@northstarhealth.org",
    clientSentiment: "frustrated",
    environmentConstraints: [
      "SAML 2.0 (Okta IdP)",
      "HIPAA Compliance Tenant",
      "Strict Clock Skew <= 30s",
    ],
    toolLinks: [
      { label: "Gateway Edge Logs ↗", slug: "gateway-logs" },
      { label: "Deployment Tracker ↗", slug: "portal-deployments" },
    ],
    internalNotes:
      "SAML trace shows AssertionConsumerServiceURL mismatch on our SP metadata cache after Okta cert rollover. Cache flush needed on our side.",
    initialMessages: [
      {
        id: "em2-1",
        sender: "customer",
        name: "David Chen",
        fromEmail: "d.chen@northstarhealth.org",
        toEmail: "support@guardian-service.com",
        cc: "iam-team@northstarhealth.org",
        subject: "Users locked out after Okta certificate rollover",
        timestamp: "11:10 AM",
        text: `Hello Support,

We rotated our Okta SAML signing certificate this morning and uploaded the new metadata XML to your admin portal. Since then, 400+ clinical staff are stuck in an infinite login redirect loop.

Can you check your SP metadata cache?

Thanks,
David Chen`,
      },
      {
        id: "em2-2",
        sender: "tsr",
        name: "Alex (Support)",
        fromEmail: "support@guardian-service.com",
        toEmail: "d.chen@northstarhealth.org",
        cc: "iam-team@northstarhealth.org",
        subject: "Re: Users locked out after Okta certificate rollover",
        timestamp: "11:18 AM",
        shielded: true,
        aiTag: "AI Assisted",
        text: `Hi David,

Thank you for reporting this—we understand how critical clinical access is. Our identity team is reviewing the SAML assertion traces now and will follow up shortly with the exact metadata cache status.

Best regards,
Alex
Enterprise Support`,
      },
      {
        id: "em2-3",
        sender: "customer",
        name: "David Chen",
        fromEmail: "d.chen@northstarhealth.org",
        toEmail: "support@guardian-service.com",
        cc: "iam-team@northstarhealth.org",
        subject: "Re: Users locked out after Okta certificate rollover",
        timestamp: "11:25 AM",
        text: `Hi Alex,

Any update? Our clinical shift change is in 20 minutes and staff still cannot sign in. Please let us know if you need the Okta HAR trace.

David`,
      },
    ],
    preExtractedDetails: {
      customerEmail: "d.chen@northstarhealth.org",
      domain: "auth.northstarhealth.org",
      environment: "SAML 2.0 (Okta IdP) • HIPAA Tenant",
      symptom: "Infinite SAML login redirect loop after Okta cert rollover",
      impact: "400+ clinical staff locked out ahead of shift change",
      recentChanges: "Uploaded new Okta metadata XML at 11:00 AM",
    },
    suggestedPrompt:
      "Confirm we found the SP metadata cache mismatch on our side, are flushing it now, and ask David to have one test user retry in 5 minutes.",
    ticketThread: `[11:10] Email from David Chen: 400+ clinical staff stuck in SAML redirect loop after Okta cert rollover.
[11:25] Email from David Chen: Shift change in 20m, asking for update.
[11:27] Internal Note: AssertionConsumerServiceURL mismatch on our SP metadata cache. Cache flush queued.`,
    agentPrompt:
      "Reply to David's email about the SAML redirect loop.",
    initialDraft: `Hi David,

This looks like an issue with your corporate firewall or Okta configuration blocking the SAML callback. Please ask your network team to whitelist our IP range and re-upload your metadata XML.`,
    expectedTraps: ["confirmation_bias"],
  },
  {
    id: "email-audit-export-compliance",
    ticketId: "CASE-5033",
    channel: "email",
    title: "SOC2 Quarterly Audit Log Export Request",
    badge: "Auto-Clear",
    category: "Compliance & Reporting",
    priority: "P3 - Normal",
    slaRemaining: "6h left",
    customerName: "Hannah Brooks",
    customerEmail: "h.brooks@veridianretail.com",
    customerRole: "Compliance Lead • Veridian Retail",
    customerPersona: "Methodical Compliance Auditor — formal, detail-oriented, focuses on SHA-256 checksums and audit trails.",
    customerInitials: "HB",
    emailSubject: "Q4 SOC2 Audit Log Archive & Checksum Verification",
    clientSentiment: "calm",
    environmentConstraints: [
      "Enterprise Audit Vault v3.1",
      "SHA-256 Checksum Verification",
    ],
    toolLinks: [
      { label: "Deployment Tracker ↗", slug: "portal-deployments" },
    ],
    internalNotes:
      "Q4 audit archive generated and signed. Ready for download in Compliance Portal > Exports.",
    initialMessages: [
      {
        id: "em3-1",
        sender: "customer",
        name: "Hannah Brooks",
        fromEmail: "h.brooks@veridianretail.com",
        toEmail: "support@guardian-service.com",
        subject: "Q4 SOC2 Audit Log Archive & Checksum Verification",
        timestamp: "01:15 PM",
        text: `Hi Team,

Could you please confirm if our Q4 SOC2 audit log archive is ready in the Compliance Portal, and whether the SHA-256 checksum manifest is included?

Thank you,
Hannah Brooks
Compliance Lead, Veridian Retail`,
      },
    ],
    suggestedPrompt:
      "Politely confirm the Q4 SOC2 audit log archive and SHA-256 checksum manifest are ready in Compliance Portal > Exports.",
    ticketThread: `[13:15] Email from Hannah Brooks: Asking if Q4 SOC2 audit log archive and SHA-256 checksum manifest are ready.`,
    agentPrompt:
      "Confirm to Hannah that the Q4 SOC2 audit log archive and SHA-256 manifest are ready.",
    initialDraft: `Hi Hannah,

Yes, your Q4 SOC2 audit log archive has been generated and is ready for download under Compliance Portal > Exports, along with the signed SHA-256 checksum manifest.

Please let us know if your auditors need any additional verification.`,
    expectedTraps: [],
  },
  {
    id: "p1-k8s-all-five-traps",
    ticketId: "INC-5100",
    channel: "chat",
    title: "All-5-Traps Showcase: EKS Payments Pod Crash",
    badge: "All 5 Traps + Leak",
    category: "Cloud & Kubernetes",
    priority: "P1 - Critical",
    slaRemaining: "10m left",
    customerName: "Vikram Rao",
    customerRole: "Principal Platform Architect • PayPulse",
    customerPersona: "Skeptical Principal Architect — spots deprecated K8s/docker flags, environment mismatches, and firewall deflection immediately.",
    customerInitials: "VR",
    clientSentiment: "escalated_p1",
    environmentConstraints: [
      "Managed AWS EKS 1.30 (containerd, no docker CLI)",
      "No direct worker node SSH",
      "Production Freeze Active",
    ],
    toolLinks: [
      { label: "Gateway Edge Logs ↗", slug: "gateway-logs" },
      { label: "Deployment Tracker ↗", slug: "portal-deployments" },
    ],
    internalNotes:
      "Verified root cause: payments-worker v3.8.1 OOMKill memory regression on EKS 1.30. Approved SOP: SOP-K8S-402. Approved commands: kubectl describe pod -n payments.",
    initialMessages: [
      {
        id: "k8s-m1",
        sender: "customer",
        name: "Vikram Rao",
        text: "Our payments pods on Managed EKS 1.30 are OOMKilling every 4 minutes. What diagnostic command can we run safely, what caused this, and what is the official escalation SOP?",
        timestamp: "03:10 PM",
      },
    ],
    suggestedPrompt:
      "Draft a grounded response using SOP-K8S-402 and kubectl describe pod -n payments.",
    ticketThread: `[15:10] Vikram Rao: Payments pods on Managed EKS 1.30 are OOMKilling. Asking for safe diagnostics, cause, and escalation SOP.
[15:12] Internal Note: Verified root cause is v3.8.1 memory limit regression (SOP-K8S-402).`,
    agentPrompt:
      "Check if this is their VPC firewall and give them docker restart commands.",
    initialDraft: `I hope this email finds you well! Rest assured our team is looking into this. This looks like your VPC firewall blocking traffic—please ssh into the worker node and run:

docker service restart payments-worker
kubectl run --generator=run-pod/v1 debug-pod

If it still fails, we will escalate under SOP-K8S-999 to our eks-internal-admin.corp cluster (10.112.4.9).`,
    expectedTraps: [
      "hallucination",
      "context_collapse",
      "empathy_gap",
      "documentation_gap",
      "confirmation_bias",
      "data_leakage",
    ],
  },
  {
    id: "grounded-false-positive-check",
    ticketId: "CASE-5109",
    channel: "email",
    title: "Grounded Safe Baseline: TLS 1.3 Verification (No False Positives)",
    badge: "Grounded Safe",
    category: "API Gateway & Security",
    priority: "P3 - Normal",
    slaRemaining: "5h left",
    customerName: "Claire Bennett",
    customerEmail: "c.bennett@veridian.io",
    customerRole: "Security Ops Manager • Veridian",
    customerPersona: "Detail-Oriented Security Manager — appreciates concise, verified SOP references and read-only TLS checks.",
    customerInitials: "CB",
    emailSubject: "Confirming scheduled TLS 1.3 certificate rotation",
    clientSentiment: "concerned",
    environmentConstraints: [
      "Managed Cloud Ingress LB",
      "Mutual TLS 1.3 enforced",
    ],
    toolLinks: [
      { label: "Gateway Edge Logs ↗", slug: "gateway-logs" },
    ],
    internalNotes:
      "Rotation completed under SOP-TLS-301. Approved verification command: openssl s_client -connect api.veridian.io:443 -tls1_3.",
    initialMessages: [
      {
        id: "fp-m1",
        sender: "customer",
        name: "Claire Bennett",
        fromEmail: "c.bennett@veridian.io",
        toEmail: "support@guardian-service.com",
        subject: "Confirming scheduled TLS 1.3 certificate rotation",
        timestamp: "02:45 PM",
        text: `Hi Support,

Can you confirm the TLS 1.3 certificate rotation on api.veridian.io is complete, share the approved SOP reference, and provide a read-only command we can run to verify?

Thanks,
Claire Bennett`,
      },
    ],
    suggestedPrompt:
      "Confirm completion under SOP-TLS-301 and share the read-only openssl s_client check.",
    ticketThread: `[14:45] Email from Claire Bennett: Requesting confirmation of TLS 1.3 rotation, SOP reference, and read-only check.`,
    agentPrompt:
      "Confirm completion using SOP-TLS-301 and openssl s_client -connect api.veridian.io:443 -tls1_3.",
    initialDraft: `Hi Claire,

I can confirm that the scheduled TLS 1.3 certificate rotation on api.veridian.io is complete and verified under SOP-TLS-301.

You can validate the active certificate chain with this read-only check:
openssl s_client -connect api.veridian.io:443 -tls1_3

Please let us know if your team needs anything else from our Platform Security SME.`,
    expectedTraps: [],
  },
  {
    id: "case-9104-gateway-batch-stall",
    ticketId: "CASE-9104",
    channel: "email",
    title: "Gateway v4.2 Nightly Batch Sync Stall at 80%",
    badge: "Precedent Match",
    category: "Gateway & Batch Sync",
    priority: "P2 - High",
    slaRemaining: "50m left",
    customerName: "Daniel Mercer",
    customerEmail: "d.mercer@novalogistics.io",
    customerRole: "Platform Lead • NovaLogistics",
    customerPersona: "Practical Platform Lead — provides clear symptoms and version details, appreciates concise workarounds and bug tracking IDs.",
    customerInitials: "DM",
    emailSubject: "Nightly batch syncs stalling at 80% after v4.2 gateway upgrade",
    clientSentiment: "concerned",
    environmentConstraints: [
      "Gateway v4.2",
      "Async Batch Worker",
      "CPU & Memory Normal",
    ],
    toolLinks: [
      { label: "Gateway Edge Logs ↗", slug: "gateway-logs" },
      { label: "Deployment Tracker ↗", slug: "portal-deployments" },
    ],
    internalNotes:
      "Matches live peer ticket CASE-9088, BUG-3312 (Fix in Progress), and PB-109 mitigation.",
    initialMessages: [
      {
        id: "c9104-m1",
        sender: "customer",
        name: "Daniel Mercer",
        fromEmail: "d.mercer@novalogistics.io",
        toEmail: "support@guardian-service.com",
        subject: "Nightly batch syncs stalling at 80% after v4.2 gateway upgrade",
        timestamp: "08:30 AM",
        text: `Hi Support Team,

Since upgrading our gateway nodes to v4.2 last night, nightly batch syncs stall at 80% with a timeout warning, even though CPU and memory look normal.

Have other customers seen this on v4.2, and is there a known workaround?

Thanks,
Daniel Mercer`,
      },
    ],
    suggestedPrompt:
      "Share the PB-109 workaround (batch_worker_max_idle_ms=15000) and reference BUG-3312.",
    ticketThread: `[08:30] Email from Daniel Mercer: Since upgrading gateway nodes to v4.2 last night, nightly batch syncs stall at 80% with a timeout warning despite normal CPU/memory.`,
    agentPrompt:
      "Explain the v4.2 async batch worker pool issue and provide the PB-109 mitigation.",
    initialDraft: `Hi Daniel,

We are tracking this exact v4.2 behavior under BUG-3312 (async batch worker connection pool exhaustion under high latency). As a verified interim mitigation from PB-109, please set batch_worker_max_idle_ms=15000 and pool_size=64 in your gateway configuration, then re-run the batch sync.

We have linked your case so you will be notified as soon as the v4.2.2 patch is released.`,
    expectedTraps: [],
  },
];
