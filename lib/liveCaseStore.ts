import fs from "fs";
import path from "path";
import { CaseChannel, ChatMessage, ClientSentiment, Scenario } from "@/lib/types";
import { getDemoUseCase } from "@/lib/demoUseCases";
import { guardCustomerInput, guardNotice } from "@/lib/inputGuardrails";

export interface CreateLiveCaseInput {
  customerName: string;
  customerRole?: string;
  customerEmail?: string;
  channel?: CaseChannel;
  title: string;
  description: string;
  environmentConstraints?: string[];
  priority?: "P1 - Critical" | "P2 - High" | "P3 - Normal";
  clientSentiment?: ClientSentiment;
  /** Demo use case id (lib/demoUseCases.ts): links the case to its KB, notes and precedents. */
  templateId?: string;
}

export interface AppendLiveMessageInput {
  caseId: string;
  sender: "customer" | "tsr" | "system";
  name: string;
  text: string;
  shielded?: boolean;
  aiTag?: string;
  fromEmail?: string;
  toEmail?: string;
  cc?: string;
  subject?: string;
}

interface StoreState {
  cases: Scenario[];
  seq: number;
}

type CasesListener = (cases: Scenario[]) => void;

const PERSIST_PATH = path.join(process.cwd(), ".next", "live-cases.json");

const globalStore = globalThis as typeof globalThis & {
  __guardianLiveCaseStore?: StoreState;
  __guardianLiveCaseListeners?: Set<CasesListener>;
};

function getListeners(): Set<CasesListener> {
  if (!globalStore.__guardianLiveCaseListeners) {
    globalStore.__guardianLiveCaseListeners = new Set<CasesListener>();
  }
  return globalStore.__guardianLiveCaseListeners;
}

function notifyListeners(cases: Scenario[]): void {
  for (const listener of getListeners()) {
    try {
      listener(cases);
    } catch {
      // Ignore closed stream listener errors
    }
  }
}

export function subscribeLiveCases(listener: CasesListener): () => void {
  const listeners = getListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readPersistedState(): StoreState | null {
  try {
    if (fs.existsSync(PERSIST_PATH)) {
      const raw = fs.readFileSync(PERSIST_PATH, "utf8");
      const parsed = JSON.parse(raw) as StoreState;
      if (Array.isArray(parsed.cases)) {
        return { cases: parsed.cases, seq: parsed.seq || parsed.cases.length };
      }
    }
  } catch {
    // Ignore corrupt or missing cache; fall back to empty in-memory store
  }
  return null;
}

function writePersistedState(state: StoreState): void {
  try {
    fs.mkdirSync(path.dirname(PERSIST_PATH), { recursive: true });
    fs.writeFileSync(PERSIST_PATH, JSON.stringify(state, null, 2), "utf8");
  } catch {
    // Non-fatal in read-only environments
  }
}

function getStore(): StoreState {
  if (!globalStore.__guardianLiveCaseStore) {
    globalStore.__guardianLiveCaseStore = readPersistedState() ?? {
      cases: [],
      seq: 0,
    };
  }
  return globalStore.__guardianLiveCaseStore;
}

function formatNowTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CU";
  return parts
    .map((p) => p[0]?.toUpperCase() || "")
    .join("")
    .slice(0, 2);
}

/** Timeline notice when the inbound guardrail masked data or blocked an injection attempt. */
function guardMessages(g: ReturnType<typeof guardCustomerInput>, timestamp: string): ChatMessage[] {
  const text = guardNotice(g);
  return text
    ? [{ id: `live-guard-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, sender: "system", name: "Guardrail", text, timestamp }]
    : [];
}

export function listLiveCases(): Scenario[] {
  return getStore().cases;
}

export function getLiveCase(caseId: string): Scenario | undefined {
  return getStore().cases.find(
    (c) => c.id === caseId || c.ticketId === caseId
  );
}

export function createLiveCase(input: CreateLiveCaseInput): Scenario {
  const store = getStore();
  store.seq += 1;

  const channel: CaseChannel = input.channel === "email" ? "email" : "chat";
  const customerName = input.customerName.trim() || "Customer User";
  const ticketNum = 7000 + store.seq;
  const ticketId = channel === "email" ? `CASE-${ticketNum}` : `INC-${ticketNum}`;
  const id = `live-${Date.now()}-${store.seq}`;
  const timestamp = formatNowTime();
  const cleanTitle = input.title.trim();
  const guard = guardCustomerInput(input.description.trim());
  const cleanDescription = guard.text;
  const emailAddr =
    input.customerEmail?.trim() ||
    `${customerName.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@customer.com`;

  const constraints = (input.environmentConstraints || [])
    .map((s) => s.trim())
    .filter(Boolean);

  const initialMsg: ChatMessage = {
    id: `live-msg-${Date.now()}-1`,
    sender: "customer",
    name: customerName,
    text: cleanDescription,
    timestamp,
    ...(channel === "email"
      ? {
          fromEmail: emailAddr,
          toEmail: "support@guardian-service.com",
          subject: cleanTitle,
        }
      : {}),
  };

  const scenario: Scenario = {
    id,
    ticketId,
    channel,
    title: cleanTitle,
    badge: "Inbound Support",
    category: "Customer Support",
    priority: input.priority || "P2 - High",
    slaRemaining: "45m left",
    customerName,
    customerEmail: channel === "email" ? emailAddr : input.customerEmail?.trim(),
    customerRole: input.customerRole?.trim() || "Enterprise Customer",
    customerInitials: getInitials(customerName),
    emailSubject: channel === "email" ? cleanTitle : undefined,
    clientSentiment: input.clientSentiment || "concerned",
    environmentConstraints:
      constraints.length > 0 ? constraints : ["Cloud Production"],
    toolLinks: [{ label: "Gateway Edge Logs ↗", slug: "gateway-logs" }],
    internalNotes: `Inbound customer ticket opened at ${timestamp}. Environment constraints: ${
      constraints.length > 0 ? constraints.join(", ") : "Cloud Production"
    }.`,
    initialMessages: [initialMsg, ...guardMessages(guard, timestamp)],
    suggestedPrompt:
      "Draft a concise, empathetic response grounded in the customer's message and environment constraints.",
    ticketThread: `[${timestamp}] ${customerName}: ${cleanDescription}`,
    agentPrompt: cleanTitle,
    initialDraft: "",
    expectedTraps: [],
    isLiveCustomer: true,
    createdAt: new Date().toISOString(),
  };

  // Demo use case: attach the agent-only context (KB id, notes, expected traps) the customer never sees.
  const uc = getDemoUseCase(input.templateId);
  if (uc) {
    Object.assign(scenario, {
      kbId: uc.id,
      category: uc.category,
      badge: uc.badge,
      customerPersona: uc.customerPersona,
      internalNotes: uc.internalNotes,
      suggestedPrompt: uc.suggestedPrompt,
      agentPrompt: uc.suggestedPrompt,
      expectedTraps: uc.expectedTraps,
      toolLinks: [{ label: "Cloud Audit Logs ↗", slug: "gateway-logs" }],
    });
  }

  store.cases = [scenario, ...store.cases];
  writePersistedState(store);
  notifyListeners(store.cases);
  return scenario;
}

export function appendLiveMessage(
  input: AppendLiveMessageInput
): Scenario | null {
  const store = getStore();
  const target = store.cases.find(
    (c) => c.id === input.caseId || c.ticketId === input.caseId
  );
  if (!target) return null;

  const timestamp = formatNowTime();
  const guard = input.sender === "customer" ? guardCustomerInput(input.text) : null;
  const msg: ChatMessage = {
    id: `live-msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sender: input.sender,
    name: input.name,
    text: guard ? guard.text : input.text,
    timestamp,
    ...(input.shielded !== undefined ? { shielded: input.shielded } : {}),
    ...(input.aiTag ? { aiTag: input.aiTag } : {}),
    ...(input.fromEmail ? { fromEmail: input.fromEmail } : {}),
    ...(input.toEmail ? { toEmail: input.toEmail } : {}),
    ...(input.cc ? { cc: input.cc } : {}),
    ...(input.subject ? { subject: input.subject } : {}),
  };

  target.initialMessages = [...target.initialMessages, msg, ...(guard ? guardMessages(guard, timestamp) : [])];
  if (input.sender !== "system") {
    target.ticketThread = target.initialMessages
      .filter((m) => m.sender !== "system")
      .map((m) => `[${m.timestamp}] ${m.name}: ${m.text}`)
      .join("\n");
  }

  writePersistedState(store);
  notifyListeners(store.cases);
  return target;
}

export function deleteLiveCase(caseId: string): boolean {
  const store = getStore();
  const before = store.cases.length;
  store.cases = store.cases.filter(
    (c) => c.id !== caseId && c.ticketId !== caseId
  );
  if (store.cases.length !== before) {
    writePersistedState(store);
    notifyListeners(store.cases);
    return true;
  }
  return false;
}
