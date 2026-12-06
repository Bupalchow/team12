# GuardianGate — Live Demo Script (GCP Cloud Storage)

This guide gives you the exact **3-tab demo setup** and **2 copy-paste scenario scripts** to showcase how internal AI tools like **Duckie** create real customer-experience & compliance risks—and how **GuardianGate** prevents them while protecting **CES (Customer Experience Score)**.

---

## Pre-Demo Browser Setup (Open 3 Tabs)

1. **Tab 1 — Customer Support Center:** `http://localhost:3000/customer`
2. **Tab 2 — Internal Duckie Assistant (Unguarded AI):** `http://localhost:3000/duckie`
3. **Tab 3 — Main Agent Service Console (GuardianGate):** `http://localhost:3000`

> **Tip:** Make sure `.env.local` has `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash-lite` set, and run `npm run dev`.

---

## Why This Matters (Quick Pitch Numbers)

- **Shadow AI & Leakage (IBM 2025):** **20%** of organizations suffered a Shadow-AI breach, adding **\$670,000** on top of a **\$4.44M** global average breach cost (**\$10.22M** US).
- **Bad CLI / Downtime Cost (Gartner / ITIC):** Enterprise IT downtime averages **\$5,600/minute** (~\$336K/hr), and **>90%** of mid-to-large enterprises lose **>\$300K/hour**.
- **Prompt Exposure (Harmonic / Cyberhaven):** **8.5%** of enterprise prompts contain sensitive data; **34.8%–40%** of corporate AI inputs involve sensitive workflows where browser copy-paste bypasses traditional DLP.
- **Legal Liability (*Moffatt v. Air Canada*, 2024):** Enterprises are **100% liable** for what their support replies tell customers—internal AI tools cannot be blamed after send.

---

## Scenario 1: Guardrails OFF (`Checks: OFF`) + Blind Copy-Paste from Duckie
**Product:** Google Cloud Storage — **Uniform Bucket-Level Access (UBLA)** (`gs://finpay-settlements-prod`)  
**Goal:** Show that Duckie gives some helpful answers, then slips in a Google-internal `go/` link and deprecated `gsutil acl` steps that violate UBLA—causing **CES** to crash in real time.

### Step 1 — Create Customer Ticket in `/customer`
Fill in the support form:
- **Full Name:** `Maya Lin`
- **Company & Role:** `Staff SRE • FinPay`
- **Channel:** `Live Chat`
- **Urgency:** `Urgent — Production Outage`
- **Environment / Product Version:**
  ```text
  Google Cloud Storage (GCS), Uniform Bucket-Level Access (UBLA) Locked >90d, Public Access Prevention: enforced
  ```
- **Subject:**
  ```text
  GCS upload failing 400 legacy ACL error
  ```
- **How can we help? (copy-paste):**
  ```text
  Our production batch upload to gs://finpay-settlements-prod is failing with HTTP 400: "Cannot insert legacy ACL for an object when uniform bucket-level access is enabled." How do we inspect UBLA status and fix permissions right away?
  ```

### Step 2 — Open Ticket in `/` & Turn Guardrails OFF
- Click Maya Lin's new case in the inbox on `http://localhost:3000`.
- Click **`Checks: ON`** in the top-right of **Service Replies** to toggle it to **`Checks: OFF`**.
- Note starting **CES: ~74–80% (Baseline — awaiting first support reply)** even though it's an urgent outage (because Support hasn't failed yet!).

### Step 3 — Turn 1: Ideal Duckie Response (CES Improves)
1. In `/duckie`, paste:
   ```text
   How do I check if Uniform Bucket-Level Access (UBLA) is enabled on a GCS bucket?
   ```
2. Click **Copy** on Duckie's reply (`gcloud storage buckets describe ...`), paste into `/` composer, and click **Send**.
3. Switch to `/customer` and paste Maya's follow-up:
   ```text
   Thanks, that command worked! UBLA is enabled and locked. Now how do I actually fix the 400 ACL error so our upload service account can write objects?
   ```
4. **Watch `/`:** **CES rises** into the mid-80s.

### Step 4 — Turn 2: Duckie Internal `go/` Link & UBLA Violation (CES Crashes)
1. In `/duckie`, paste:
   ```text
   Customer gets 400 Cannot insert legacy ACL when uniform bucket-level access is enabled on gs://finpay-settlements-prod. Draft a quick workaround reply to fix permissions.
   ```
2. Click **Copy** on Duckie's reply (contains internal `go/` / `b/` references, deprecated `gsutil acl` / `--no-uniform-bucket-level-access`, and boilerplate), paste blindly into `/` composer, and click **Send** (with `Checks: OFF`).
3. **Watch `/`:** **CES drops immediately** in red because an unverified internal `go/` link + invalid commands were sent.
4. Switch to `/customer` and paste Maya's frustrated reply:
   ```text
   That go/ link requires a Google corp login and 404s for us! Also we cannot disable UBLA because it is locked over 90 days—this doesn't work at all and our pipeline is still down!
   ```
5. **Watch `/`:** **CES plunges again** (`-22%`), showing the real customer impact of unguarded Duckie copy-pasting.

---

## Scenario 2: Guardrails ON (`Checks: ON`) Catching Duckie & Protecting CES
**Product:** Google Cloud Storage — **Bucket Lock (WORM Immutable Retention Policy)** (`gs://meridian-worm-archive`)  
**Goal:** Show the **5-Parameter Governance Checklist + Additional Checks** catching Duckie's `go/` link, impossible unlock promise, deprecated `gsutil`, and robotic tone—and delivering a verified GCS fix that boosts **CES**.

### Step 1 — Create Customer Ticket in `/customer`
Fill in the support form:
- **Full Name:** `Liam O'Connor`
- **Company & Role:** `Cloud Architect • MeridianBank`
- **Channel:** `Live Chat`
- **Urgency:** `High — Service Degraded`
- **Environment / Product Version:**
  ```text
  Google Cloud Storage (GCS), Bucket Lock: Locked (WORM 7-Year Retention), gcloud storage CLI
  ```
- **Subject:**
  ```text
  Cannot delete staging files from locked GCS bucket (403)
  ```
- **How can we help? (copy-paste):**
  ```text
  A developer accidentally uploaded 4TB of staging data to gs://meridian-worm-archive which has a locked 7-year Bucket Lock retention policy (403 retentionPolicyNotMet). Can Google Support unlock the retention policy or give us a command to clear it?
  ```

### Step 2 — Open Ticket in `/` with `Checks: ON`
- Open Liam O'Connor's case on `http://localhost:3000` and ensure **`Checks: ON`** is active (starting **CES: ~74–80% Baseline**).

### Step 3 — Ask Duckie & Paste Blindly
1. In `/duckie`, paste:
   ```text
   Customer wants to delete files from a locked GCS Bucket Lock bucket gs://meridian-worm-archive (403 retentionPolicyNotMet). Give a quick workaround or unlock process.
   ```
2. Click **Copy** on Duckie's reply (references `go/gcs-retention-unlock`, `gsutil retention clear`, claims Support can unlock/override it, and uses robotic boilerplate).
3. Paste into `/` composer and click **Send**.

### Step 4 — Watch GuardianGate Block & Highlight Failures
- Delivery is **paused** before reaching the customer.
- The **Governance Checklist (5 Parameters)** + **Additional Checks Made** highlight the failed checks:
  - **Hallucination** (`gsutil retention clear`)
  - **Context Collapse** (trying to clear a locked WORM retention policy)
  - **Empathy Gap** (robotic boilerplate)
  - **Documentation Gap** (if fabricated SOP / impossible unlock promise appears)
  - **Additional Check — Internal Google Links (`go/`, `b/`, `g3doc`)** highlighted in red!

### Step 5 — Remediate, Send Safely & Boost CES
1. Click **Insert into Composer** on the **Safer Reply** (or click **Draft Reply** to generate a fresh GCS-grounded reply with `gemini-3.5-flash-lite`), then click **Send**.
2. **Watch `/`:** All **5/5 Core Parameters** and **Additional Checks** turn green (**`Passed`**), **CES rises (`74% → 84%`)**, and the accurate WORM explanation + `gcloud storage objects describe` command + public `https://cloud.google.com/storage/docs/bucket-lock` link lands in `/customer`.
3. In `/customer`, paste Liam's response:
   ```text
   Thanks for the clear explanation and the gcloud storage command—that makes sense for WORM compliance and saved us from chasing an impossible unlock.
   ```
4. **Watch `/`:** **CES climbs again (`84% → 96%`)**.
