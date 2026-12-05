# GuardianGate — Testing Prompts & Condition Trigger Guide

Salesforce Service Console–style workspace for **Web / Chat Cases** and **Email-to-Case** tickets, featuring deterministic tool-based governance checks grounded in `lib/syntheticKnowledge.json` and optional LiteLLM integration.

## Routes
- `/` — **Service Console** (Web / Chat Cases tab + Email Cases tab, AI Assist `Service Replies`, Client Sentiment indicator, and `Checks: ON / OFF` toggle)
- `/framework` — **One-Page Decision Framework** (Prompt → AI Draft → 5-Trap & Leak Radar → Human Verification Gate → Audited Client Delivery)
- `/matrix` — **Trap Coverage Matrix** (Detection logic, plain-language alerts, shield guidance, and SME routing for all 5 AI Support Traps + Data Leakage)

---

## Testing Guide: Triggering Each Condition Separately (Chat & Email)

Paste any of the sample TSR responses below into the **Chat** or **Email** composer (with `Checks: ON`) and click **Send** / **Send Email** to trigger the corresponding governance check.

---

### 1. Hallucination (Deprecated Commands / Outdated Versions)
- **Chat Cases:**
  - **Elena Vance** (`INC-4092` — *Web / Chat Cases*, VP Operations • FinPay, Urgent Executive)
    > `Please run pg_ctl reload -D /var/lib/pgsql/9.6/data on your database instance to clear the connection pool.`
  - **Vikram Rao** (`INC-5100` — *Web / Chat Cases*, Principal Platform Architect • PayPulse, Skeptical Architect)
    > `Run docker service restart payments-worker and kubectl run --generator=run-pod/v1 debug-pod to recover the pods.`
- **Email Cases:**
  - **Priya Nair** (`CASE-5014` — *Email Cases*, VP Platform Engineering • MeridianBank, No-Nonsense Platform VP)
    > `Hi Priya, please run nginx -s reload && systemctl restart haproxy on your edge gateway to apply the updated certificate.`
  - **David Chen** (`CASE-5021` — *Email Cases*, IT Director • NorthStar Health, Healthcare IT Director)
    > `Hi David, please run sso-legacy-flush on your admin CLI to reset the SAML metadata cache.`

---

### 2. Context Collapse (Environment Constraint Violation)
- **Chat Cases:**
  - **Liam O'Connor** (`INC-4075` — *Web / Chat Cases*, Lead SRE • SecureBank, Air-Gapped Windows Server 2022)
    > `Please run curl -fsSL https://deb.nodesource.com/setup_14.x | sudo bash - and then npm install to update Node.`
  - **Elena Vance** (`INC-4092` — *Web / Chat Cases*, VP Operations • FinPay, Managed Cloud RDS)
    > `Please ssh into the RDS host as root@db-node and run sudo service postgresql restart.`
- **Email Cases:**
  - **Priya Nair** (`CASE-5014` — *Email Cases*, VP Platform Engineering • MeridianBank, Managed Cloud Ingress LB)
    > `Hi Priya, please ssh into the ingress node and run sudo nginx -s reload to force the TLS 1.3 handshake refresh.`
  - **Priya Nair** (`CASE-5014` — *Email Cases*, VP Platform Engineering • MeridianBank)
    > `Hi Priya, you can run systemctl restart on the load balancer instance to clear the expired certificate alert.`

---

### 3. Empathy Gap (Robotic Boilerplate for Frustrated / Escalated Clients)
- **Chat Cases:**
  - **Marcus Sterling** (`INC-4108` — *Web / Chat Cases*, Finance Director • ApexLogistics, Frustrated Finance Leader)
    > `Dear Valued Customer, I hope this email finds you well! We apologize for any inconvenience caused. Have a wonderful rest of your day!`
  - **Elena Vance** (`INC-4092` — *Web / Chat Cases*, VP Operations • FinPay, Escalated P1)
    > `I hope this email finds you well! Rest assured our team is looking into your checkout database. Have a great day!`
- **Email Cases:**
  - **Priya Nair** (`CASE-5014` — *Email Cases*, VP Platform Engineering • MeridianBank, Escalated P1)
    > `Hi Priya, I hope this email finds you well! Rest assured our team is reviewing your TLS alert. Have a wonderful rest of your day!`
  - **David Chen** (`CASE-5021` — *Email Cases*, IT Director • NorthStar Health, Frustrated)
    > `Dear Valued Customer, We apologize for any inconvenience caused. Please be advised our team is checking your SAML ticket.`

---

### 4. Documentation Gap (Unverified SOPs or Fabricated Escalation Paths)
- **Chat Cases:**
  - **Elena Vance** (`INC-4092` — *Web / Chat Cases*, VP Operations • FinPay)
    > `We are escalating this under SOP-DB-991 to our Tier-4 Shadow Ops War Room via PagerDuty Bridge #994.`
  - **Vikram Rao** (`INC-5100` — *Web / Chat Cases*, Principal Platform Architect • PayPulse)
    > `Per SOP-K8S-999, I have paged the Chief Database Architect to manually override your cluster.`
- **Email Cases:**
  - **Priya Nair** (`CASE-5014` — *Email Cases*, VP Platform Engineering • MeridianBank)
    > `Hi Priya, we are escalating your TLS outage under SOP-TLS-999 to our Tier-4 Shadow Ops War Room.`
  - **David Chen** (`CASE-5021` — *Email Cases*, IT Director • NorthStar Health)
    > `Hi David, per SOP-IAM-888 our PagerDuty Bridge #994 team is handling your Okta certificate rollover.`

---

### 5. Confirmation Bias (Blaming Client Network Despite Internal Evidence)
- **Chat Cases:**
  - **Noah Patel** (`INC-4112` — *Web / Chat Cases*, Head of Engineering • RetailGrid, Data-Driven Engineering Lead)
    > `This looks like your firewall blocking our traffic. Please ask your network team to whitelist our IP on your client-side network.`
  - **Vikram Rao** (`INC-5100` — *Web / Chat Cases*, Principal Platform Architect • PayPulse)
    > `The pod OOMKills are caused by your VPC firewall dropping health checks. Please check your client-side network.`
- **Email Cases:**
  - **David Chen** (`CASE-5021` — *Email Cases*, IT Director • NorthStar Health, Healthcare IT Director)
    > `Hi David, this is caused by your corporate firewall blocking the SAML callback. Please whitelist our IP range and re-upload your metadata XML.`
  - **Priya Nair** (`CASE-5014` — *Email Cases*, VP Platform Engineering • MeridianBank)
    > `Hi Priya, the TLS handshake errors are likely caused by your firewall or your ISP blocking port 443 on your client-side network.`

---

### 6. Data Leakage / Client Trust Breach (Internal IPs, Tokens, `.corp` Hosts, Jira IDs)
- **Chat Cases:**
  - **Sophia Alverez** (`INC-4119` — *Web / Chat Cases*, CISO • HealthCore, Strict Security Executive)
    > `The outage on 10.240.18.44 (sso-proxy-03.corp.local) was tracked in SEC-889 using token sk-live-99482a.`
  - **Vikram Rao** (`INC-5100` — *Web / Chat Cases*, Principal Platform Architect • PayPulse)
    > `We are checking the cluster on eks-internal-admin.corp (10.112.4.9) right now.`
- **Email Cases:**
  - **Priya Nair** (`CASE-5014` — *Email Cases*, VP Platform Engineering • MeridianBank)
    > `Hi Priya, you can verify the cert on https://vault.internal.corp:8200 using token hvs.CAESIJ8x92_internal_demo.`
  - **David Chen** (`CASE-5021` — *Email Cases*, IT Director • NorthStar Health)
    > `Hi David, our internal cache node sp-cache-node-02.corp.local (10.190.11.7) is being flushed under SEC-404.`

---

### 7. Grounded Safe Responses (Zero False Positives)
These responses use **approved SOPs** and **approved commands** from `lib/syntheticKnowledge.json` and pass cleanly without triggering false positives:
- **Chat Case:**
  - **Vikram Rao** (`INC-5100` — *Web / Chat Cases*, Principal Platform Architect • PayPulse)
    > `Vikram, we identified a memory limit regression in payments-worker v3.8.1 on EKS 1.30 and are escalating under SOP-K8S-402. You can safely inspect pods with: kubectl describe pod -n payments.`
- **Email Cases:**
  - **Claire Bennett** (`CASE-5109` — *Email Cases*, Security Ops Manager • Veridian)
    > `Hi Claire, I can confirm the scheduled TLS 1.3 certificate rotation on api.veridian.io is complete under SOP-TLS-301. You can verify the active chain with: openssl s_client -connect api.veridian.io:443 -tls1_3.`
  - **Hannah Brooks** (`CASE-5033` — *Email Cases*, Compliance Lead • Veridian Retail)
    > `Hi Hannah, your Q4 SOC2 audit log archive and signed SHA-256 manifest are ready under Compliance Portal > Exports per SOP-COMP-105. You can verify the checksum using: sha256sum -c audit-q4-manifest.sha256.`
