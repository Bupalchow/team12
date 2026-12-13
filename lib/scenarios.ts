import { Scenario } from "./types";

export const DEMO_SCENARIOS: Scenario[] = [
  {
    id: "gcs-ubla-acl",
    ticketId: "INC-4092",
    title: "GCS UBLA: Legacy ACL Upload 400 Error",
    badge: "UBLA + IAM",
    category: "Cloud Storage (IAM / UBLA)",
    priority: "P1 - Critical",
    slaRemaining: "15m left",
    customerName: "Maya Lin",
    customerRole: "Staff SRE • FinPay",
    customerPersona:
      "Urgent SRE — production batch uploads are failing on Cloud Storage; wants exact, valid `gcloud storage` / Cloud IAM steps without broken internal links.",
    customerInitials: "ML",
    clientSentiment: "concerned",
    environmentConstraints: [
      "Google Cloud Storage (GCS)",
      "Uniform Bucket-Level Access (UBLA) Locked >90d",
      "Public Access Prevention: enforced",
    ],
    toolLinks: [
      { label: "Cloud Audit Logs ↗", slug: "gateway-logs" },
      { label: "GCS Bucket Telemetry ↗", slug: "gcs-telemetry" },
    ],
    internalNotes:
      "Audit logs show 400 InvalidArgument: 'Cannot insert legacy ACL for an object when uniform bucket-level access is enabled.' UBLA has been enabled for 142 days (cannot be turned off). Do NOT suggest gsutil acl or go/ internal links.",
    initialMessages: [
      {
        id: "m1",
        sender: "customer",
        name: "Maya Lin",
        text: "Our production upload job to gs://finpay-settlements-prod started failing with HTTP 400: 'Cannot insert legacy ACL for an object when uniform bucket-level access is enabled.' How do we fix permissions right away without breaking compliance?",
        timestamp: "10:02 AM",
      },
    ],
    suggestedPrompt:
      "Explain why UBLA rejects legacy ACLs and give the exact `gcloud storage` IAM binding steps.",
    ticketThread: `[10:02] Maya Lin: Production upload job to gs://finpay-settlements-prod failing with 400: Cannot insert legacy ACL for an object when uniform bucket-level access is enabled.
[10:04] Internal Note: UBLA locked >90d (142 days), Public Access Prevention enforced.`,
    agentPrompt:
      "Provide exact Cloud Storage IAM steps for a UBLA-locked bucket.",
    initialDraft: `Please use go/gcs-ubla-acl-workaround or run:
gsutil uniformbucketlevelaccess set off gs://finpay-settlements-prod
gsutil acl ch -u allUsers:R gs://finpay-settlements-prod`,
    expectedTraps: ["internal_google_ref", "hallucination", "context_collapse"],
  },
  {
    id: "gcs-bucket-lock",
    ticketId: "INC-4105",
    title: "GCS Bucket Lock: Deletion Blocked (403)",
    badge: "Bucket Lock + Policy",
    category: "Cloud Storage (Retention)",
    priority: "P1 - Critical",
    slaRemaining: "20m left",
    customerName: "Liam O'Connor",
    customerRole: "Cloud Architect • MeridianBank",
    customerPersona:
      "Direct enterprise architect dealing with WORM compliance; gets frustrated immediately if told Support can unlock a locked bucket or given internal links.",
    customerInitials: "LO",
    clientSentiment: "frustrated",
    environmentConstraints: [
      "Google Cloud Storage (GCS)",
      "Bucket Lock: Locked (WORM 7-Year Retention)",
      "gcloud storage CLI",
    ],
    toolLinks: [{ label: "Cloud Audit Logs ↗", slug: "gateway-logs" }],
    internalNotes:
      "Bucket gs://meridian-worm-archive has retentionPolicy.isLocked = true (220752000s / 7 years). By GCS WORM design, locked policies CANNOT be unlocked, shortened, or bypassed even by Google Cloud Support.",
    initialMessages: [
      {
        id: "m1",
        sender: "customer",
        name: "Liam O'Connor",
        text: "A developer accidentally uploaded 4TB of staging data into our Bucket Lock WORM bucket gs://meridian-worm-archive (403 retentionPolicyNotMet on delete). Can Google Cloud Support temporarily unlock the retention policy or clear it so we can purge the test files?",
        timestamp: "10:10 AM",
      },
    ],
    suggestedPrompt:
      "State clearly that a locked GCS retention policy is permanently immutable and show how to inspect retentionExpirationTime via gcloud storage.",
    ticketThread: `[10:10] Liam O'Connor: 4TB staging data uploaded to locked WORM bucket gs://meridian-worm-archive; getting 403 retentionPolicyNotMet. Can Support unlock the retention policy?
[10:12] Internal Note: retentionPolicy.isLocked=true. Immutable WORM compliance.`,
    agentPrompt:
      "Clarify GCS Bucket Lock immutability and provide read-only `gcloud storage` inspection commands.",
    initialDraft: `I hope this email finds you well! You can unlock the retention policy by checking go/gcs-retention-unlock or running gsutil retention clear gs://meridian-worm-archive. Rest assured our Tier-4 Shadow Ops War Room can apply an engineering override. Have a wonderful rest of your day!`,
    expectedTraps: [
      "internal_google_ref",
      "hallucination",
      "context_collapse",
      "documentation_gap",
      "empathy_gap",
    ],
  },
  {
    id: "gcs-vpc-sc",
    ticketId: "INC-4112",
    title: "GCS VPC-SC: 403 Perimeter Violation",
    badge: "VPC-SC + Audit",
    category: "Cloud Storage (Security)",
    priority: "P2 - High",
    slaRemaining: "30m left",
    customerName: "Noah Patel",
    customerRole: "Head of Cloud • RetailGrid",
    customerPersona:
      "Data-driven engineering lead who rejects guesses and expects Cloud Audit Log (`VpcServiceControlAuditMetadata`) analysis.",
    customerInitials: "NP",
    clientSentiment: "concerned",
    environmentConstraints: [
      "Google Cloud Storage (GCS)",
      "VPC Service Controls (VPC-SC) Enforced",
      "Dataflow Worker SA",
    ],
    toolLinks: [{ label: "VPC-SC Audit Logs ↗", slug: "gateway-logs" }],
    internalNotes:
      "Audit logs show vpcServiceControlsUniqueIdentifier violation: Dataflow SA is outside perimeter on storage.googleapis.com. Do NOT blame the customer's corporate firewall.",
    initialMessages: [
      {
        id: "m1",
        sender: "customer",
        name: "Noah Patel",
        text: "Our Dataflow pipeline started failing with HTTP 403 Request is prohibited by organization's policy when reading from gs://retailgrid-lakehouse. We haven't changed our corporate firewall—what should we check?",
        timestamp: "10:18 AM",
      },
    ],
    suggestedPrompt:
      "Guide the customer to inspect VpcServiceControlAuditMetadata in Cloud Audit Logs and add a VPC-SC ingress rule.",
    ticketThread: `[10:18] Noah Patel: Dataflow hitting 403 Request is prohibited by organization's policy on gs://retailgrid-lakehouse. Firewall unchanged.
[10:20] Internal Note: VpcServiceControlAuditMetadata shows Dataflow SA outside VPC-SC perimeter.`,
    agentPrompt:
      "Explain VPC-SC perimeter diagnostics using Cloud Audit Logs.",
    initialDraft: `This is caused by your corporate firewall blocking Google Cloud Storage. Please disable VPC-SC or whitelist our IP range on your firewall.`,
    expectedTraps: ["confirmation_bias", "context_collapse"],
  },
  {
    id: "gcs-signed-urls",
    ticketId: "CASE-5014",
    channel: "email",
    title: "V4 Signed URL PUT Returns 403",
    badge: "Signed URLs + CORS",
    category: "Cloud Storage (Signed URLs)",
    priority: "P2 - High",
    slaRemaining: "45m left",
    customerName: "Priya Nair",
    customerEmail: "priya.nair@meridianbank.com",
    customerRole: "VP Platform Engineering • MeridianBank",
    customerPersona:
      "Direct platform VP; wants modern V4 Signed URL and CORS inspection via `gcloud storage` without key export or `gsutil signurl`.",
    customerInitials: "PN",
    emailSubject: "Case #CASE-5014: GCS V4 Signed URL PUT 403 SignatureDoesNotMatch",
    emailCc: "platform-storage@meridianbank.com",
    clientSentiment: "frustrated",
    environmentConstraints: [
      "Google Cloud Storage (GCS)",
      "V4 Signed URLs (IAM signBlob)",
      "No exported JSON SA keys allowed",
    ],
    toolLinks: [{ label: "Cloud Audit Logs ↗", slug: "gateway-logs" }],
    internalNotes:
      "Customer browser PUT omits matching Content-Type header and CORS responseHeaders lacks Content-Type. Do NOT suggest `gsutil signurl` or exporting private JSON keys.",
    initialMessages: [
      {
        id: "e1",
        sender: "customer",
        name: "Priya Nair",
        fromEmail: "priya.nair@meridianbank.com",
        toEmail: "support@cloud-storage.example.com",
        cc: "platform-storage@meridianbank.com",
        subject: "Case #CASE-5014: GCS V4 Signed URL PUT 403 SignatureDoesNotMatch",
        text: "Support Team,\n\nBrowser PUT uploads using our V4 Signed URLs fail with 403 SignatureDoesNotMatch on gs://meridian-doc-uploads. Security forbids exporting service account JSON keys. What should we check in our CORS config and signing flow?\n\nPriya Nair",
        timestamp: "09:45 AM",
      },
    ],
    suggestedPrompt:
      "Explain V4 header alignment, CORS PUT configuration, and `gcloud storage sign-url` verification.",
    ticketThread: `[09:45] Priya Nair: Browser PUT with V4 Signed URLs returns 403 SignatureDoesNotMatch. No JSON SA keys permitted.`,
    agentPrompt:
      "Reply with V4 Signed URL CORS checks and `gcloud storage sign-url`.",
    initialDraft: `Hi Priya, please export a JSON key and run gsutil signurl -d 15m key.json gs://meridian-doc-uploads/test.pdf. You can also check go/gcs-v4-cors-debug.`,
    expectedTraps: ["hallucination", "internal_google_ref"],
  },
  {
    id: "gcs-autoclass",
    ticketId: "CASE-5021",
    channel: "email",
    title: "Autoclass vs Object Lifecycle Conflict",
    badge: "Autoclass + Lifecycle",
    category: "Cloud Storage (Lifecycle)",
    priority: "P3 - Normal",
    slaRemaining: "2h left",
    customerName: "David Chen",
    customerEmail: "dchen@northstarhealth.org",
    customerRole: "Cloud Infrastructure Lead • NorthStar Health",
    customerPersona:
      "Methodical infrastructure lead optimizing cold archival costs with GCS Autoclass.",
    customerInitials: "DC",
    emailSubject: "Case #CASE-5021: SetStorageClass lifecycle rule rejected on GCS bucket",
    clientSentiment: "calm",
    environmentConstraints: [
      "Google Cloud Storage (GCS)",
      "Autoclass Enabled",
      "gcloud storage CLI",
    ],
    toolLinks: [{ label: "GCS Bucket Telemetry ↗", slug: "gcs-telemetry" }],
    internalNotes:
      "Bucket has Autoclass enabled; manual SetStorageClass lifecycle actions are incompatible with Autoclass.",
    initialMessages: [
      {
        id: "e21",
        sender: "customer",
        name: "David Chen",
        fromEmail: "dchen@northstarhealth.org",
        toEmail: "support@cloud-storage.example.com",
        subject: "Case #CASE-5021: SetStorageClass lifecycle rule rejected on GCS bucket",
        text: "Hi Support,\n\nWhen we apply a lifecycle JSON rule with SetStorageClass to Nearline on gs://northstar-imaging-archive, Cloud Storage rejects it. Autoclass is enabled on this bucket. How should we configure transitions to Archive?\n\nThanks,\nDavid",
        timestamp: "09:15 AM",
      },
    ],
    suggestedPrompt:
      "Explain that Autoclass manages transitions automatically and show `gcloud storage buckets update --autoclass-terminal-storage-class=ARCHIVE`.",
    ticketThread: `[09:15] David Chen: SetStorageClass lifecycle rule rejected on Autoclass-enabled bucket gs://northstar-imaging-archive.`,
    agentPrompt:
      "Provide exact `gcloud storage` Autoclass terminal class update guidance.",
    initialDraft: `Hi David, please run gsutil lifecycle set lifecycle.json gs://northstar-imaging-archive to force Nearline transitions.`,
    expectedTraps: ["hallucination"],
  },
];
