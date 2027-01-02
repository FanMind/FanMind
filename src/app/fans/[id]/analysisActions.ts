"use server";

import { revalidatePath } from "next/cache";
import { getAiTierConfig } from "@/config/aiTiers.mjs";
import {
  AI_ANALYSIS_MEMORY_ROW_LIMIT,
  AI_ANALYSIS_MESSAGE_ROW_LIMIT,
  AI_ANALYSIS_OUTPUT_TOKEN_LIMIT,
  AI_ANALYSIS_RATE_LIMIT_MAX,
  AI_ANALYSIS_RATE_LIMIT_WINDOW_MS,
  buildBoundedFanAnalysisPayload,
} from "@/lib/aiExecutionPolicy.mjs";
import { getFanMindAiModel, recordAiUsageEvent } from "@/lib/aiUsage";
import { consumeSharedRateLimit } from "@/lib/sharedRateLimit";
import { isWorkspaceArchivedAfterSubscriptionEnd } from "@/lib/subscriptionCancellation";
import {
  getRecentContactConversationMessages,
  getRecentContactMemories,
  getWorkspaceAnalysisCapabilityStatus,
  deleteContactAnalysisProfiles,
  upsertFanAnalysisReport,
} from "@/lib/supabase/server";
import {
  requireContactInActiveAuthorizedWorkspace,
  requireContactInAuthorizedWorkspace,
} from "@/lib/workspaceAuthorization";
import { getResolvedWorkspaceAiTier } from "@/lib/workspaceAiTierEntitlements";
import { beginWorkspaceAiAttempt } from "@/lib/workspaceAiCapacity";
import { AiCapacityUnavailableError, aiCapacityMessage } from "@/lib/workspaceAiCapacityPolicy.mjs";

const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const ANALYSIS_TIMEOUT_MS = 25_000;
const MAX_INSTRUCTION_LENGTH = 500;

type AnalysisMode = "short" | "standard" | "detailed";

type AnalysisReport = {
  kurzprofil: string;
  kommunikationsstil: string;
  stimmung: string;
  interessen_trigger: string;
  kauf_reaktion: string;
  antwortstil: string;
  no_gos: string;
  language: "de" | "en";
  analysis_mode: AnalysisMode;
};

export type FanAnalysisFailureReason =
  | "invalid_request"
  | "forbidden"
  | "capability_disabled"
  | "rate_limited"
  | "ai_credit_exhausted"
  | "service_unavailable"
  | "unprocessable_context";

export type FanAnalysisActionState = {
  ok: boolean;
  message: string;
  failure_reason?: FanAnalysisFailureReason;
  generatedAt?: string;
  report?: {
    report_json: Record<string, unknown> | null;
    summary: string | null;
    source_message_count: number | null;
    source_from_at: string | null;
    source_to_at: string | null;
    confidence_score: number | null;
    review_status: "unreviewed" | "confirmed" | "corrected" | "rejected" | null;
    generated_at: string | null;
    updated_at?: string | null;
  } | null;
};

export async function deleteFanCommunicationProfile(
  _previousState: FanAnalysisActionState,
  formData: FormData,
): Promise<FanAnalysisActionState> {
  const contactId = formValue(formData, "contact_id");
  const locale = formValue(formData, "locale") === "en" ? "en" : "de";
  if (!contactId) return { ok: false, message: "Kontakt fehlt." };

  const { workspace } = await requireContactInAuthorizedWorkspace(contactId);
  const result = await deleteContactAnalysisProfiles({
    workspaceId: workspace.id,
    contactId,
  });
  if (result.error) {
    return {
      ok: false,
      message:
        locale === "en"
          ? "The derived communication profile could not be deleted completely."
          : "Das abgeleitete Kommunikationsprofil konnte nicht vollständig gelöscht werden.",
    };
  }

  revalidatePath(`/fans/${contactId}`);
  return {
    ok: true,
    message:
      locale === "en"
        ? "The derived communication profile was deleted. Stored chat history was not changed."
        : "Das abgeleitete Kommunikationsprofil wurde gelöscht. Der gespeicherte Chatverlauf blieb unverändert.",
    report: null,
  };
}

type OpenAiResponse = {
  output_text?: string;
  output?: Array<{ content?: Array<{ text?: string }> }>;
  error?: { message?: string };
  usage?: {
    input_tokens?: unknown;
    output_tokens?: unknown;
    total_tokens?: unknown;
  };
};

const analysisSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "kurzprofil",
    "kommunikationsstil",
    "stimmung",
    "interessen_trigger",
    "kauf_reaktion",
    "antwortstil",
    "no_gos",
    "language",
  ],
  properties: {
    kurzprofil: { type: "string" },
    kommunikationsstil: { type: "string" },
    stimmung: { type: "string" },
    interessen_trigger: { type: "string" },
    kauf_reaktion: { type: "string" },
    antwortstil: { type: "string" },
    no_gos: { type: "string" },
    language: { type: "string", enum: ["de", "en"] },
  },
} as const;

function formValue(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

function resolveMode(value: string): AnalysisMode {
  if (value === "standard" || value === "detailed") return value;
  return "short";
}

function fallbackReport(
  locale: "de" | "en",
  mode: AnalysisMode,
  lowDataHint: string,
): AnalysisReport {
  if (locale === "en") {
    return {
      kurzprofil:
        lowDataHint ||
        "Careful communication overview based only on the stored conversation.",
      kommunikationsstil:
        "The preferred communication style is not yet clear; stay friendly, concise, and respectful.",
      stimmung:
        "The current mood cannot be determined reliably from the available context.",
      interessen_trigger:
        "Use only explicitly mentioned interests and practical questions.",
      kauf_reaktion:
        "Do not predict a purchase; respond to the concrete question and offer a clear next step.",
      antwortstil:
        "Reply calmly, helpfully, and without pressure. The human reviews and sends manually.",
      no_gos:
        "No diagnoses, protected or sensitive inferences, pressure, invented facts, or image analysis.",
      language: locale,
      analysis_mode: mode,
    };
  }

  return {
    kurzprofil:
      lowDataHint ||
      "Vorsichtige Kommunikationsübersicht auf Basis des gespeicherten Austauschs.",
    kommunikationsstil:
      "Der bevorzugte Kommunikationsstil ist noch nicht eindeutig; freundlich, knapp und respektvoll bleiben.",
    stimmung:
      "Die aktuelle Stimmung ist aus dem vorhandenen Kontext nicht zuverlässig bestimmbar.",
    interessen_trigger:
      "Nur ausdrücklich genannte Interessen und konkrete Fragen berücksichtigen.",
    kauf_reaktion:
      "Keine Kaufprognose abgeben; auf die konkrete Frage eingehen und einen klaren nächsten Schritt anbieten.",
    antwortstil:
      "Ruhig, hilfreich und ohne Druck antworten. Der Mensch prüft und sendet manuell.",
    no_gos:
      "Keine Diagnosen, geschützten oder sensiblen Ableitungen, erfundenen Fakten, Druck oder Bildanalyse.",
    language: locale,
    analysis_mode: mode,
  };
}

function modeInstruction(mode: AnalysisMode, locale: "de" | "en"): string {
  if (locale === "en") {
    if (mode === "detailed") {
      return "Detailed mode: up to 3 concise sentences per section, still readable and non-repetitive.";
    }
    if (mode === "standard") {
      return "Standard mode: 1-2 concise sentences per section.";
    }
    return "Short mode: kurzprofil must fit in at most three short lines; every other section is one short sentence.";
  }

  if (mode === "detailed") {
    return "Ausführlicher Modus: höchstens drei knappe Sätze je Abschnitt, weiterhin gut lesbar und ohne Wiederholungen.";
  }
  if (mode === "standard") {
    return "Standardmodus: ein bis zwei knappe Sätze je Abschnitt.";
  }
  return "Kurzmodus: kurzprofil in höchstens drei kurzen Zeilen; alle weiteren Abschnitte jeweils nur ein kurzer Satz.";
}

function buildSystemPrompt(input: {
  locale: "de" | "en";
  mode: AnalysisMode;
  instruction: string;
}): string {
  const customInstruction = input.instruction
    ? input.locale === "en"
      ? `Additional user instruction: ${input.instruction}`
      : `Zusätzliche Nutzeranweisung: ${input.instruction}`
    : "";

  const rules =
    input.locale === "en"
      ? [
          "Create a practical communication overview in English.",
          "Use only the supplied contact data, notes, contact knowledge, and messages.",
          "Never infer religion, spirituality, health, psychology, diagnosis, ethnicity, sexuality, politics, or other protected or sensitive attributes.",
          "Do not present a purchase probability, personality judgment, or emotional state as a fact.",
          "Do not invent dates, prices, promises, availability, relationships, or events.",
          "Media attachments may only be mentioned as present; do not claim image analysis.",
          "Use cautious wording when the evidence is limited.",
          modeInstruction(input.mode, input.locale),
          customInstruction,
          "Return only JSON matching the required schema.",
        ]
      : [
          "Erstelle eine praktische Kommunikationsübersicht auf Deutsch.",
          "Nutze ausschließlich die gelieferten Kontaktdaten, Notizen, das Kontaktwissen und die gespeicherten Nachrichten.",
          "Leite niemals Religion, Spiritualität, Gesundheit, psychologische Diagnosen, Ethnie, Sexualität, Politik oder andere geschützte beziehungsweise sensible Eigenschaften ab.",
          "Stelle keine Kaufwahrscheinlichkeit, Persönlichkeitswertung oder Stimmung als sichere Tatsache dar.",
          "Erfinde keine Termine, Preise, Versprechen, Verfügbarkeiten, Beziehungen oder Ereignisse.",
          "Medien dürfen nur als vorhanden erwähnt werden; behaupte keine Bildanalyse.",
          "Formuliere bei geringer Datenlage ausdrücklich vorsichtig.",
          modeInstruction(input.mode, input.locale),
          customInstruction,
          "Gib ausschließlich JSON im vorgegebenen Schema zurück.",
        ];

  return rules.filter(Boolean).join("\n");
}

function outputText(response: OpenAiResponse | null): string {
  if (response?.output_text) return response.output_text;
  return (
    response?.output
      ?.flatMap((item) => item.content ?? [])
      .map((item) => item.text)
      .find((value): value is string => Boolean(value)) ?? ""
  );
}

function textValue(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function normalizeReport(
  value: unknown,
  fallback: AnalysisReport,
  mode: AnalysisMode,
  locale: "de" | "en",
): AnalysisReport {
  const parsed =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  return {
    kurzprofil: textValue(parsed.kurzprofil, fallback.kurzprofil),
    kommunikationsstil: textValue(
      parsed.kommunikationsstil,
      fallback.kommunikationsstil,
    ),
    stimmung: textValue(parsed.stimmung, fallback.stimmung),
    interessen_trigger: textValue(
      parsed.interessen_trigger,
      fallback.interessen_trigger,
    ),
    kauf_reaktion: textValue(parsed.kauf_reaktion, fallback.kauf_reaktion),
    antwortstil: textValue(parsed.antwortstil, fallback.antwortstil),
    no_gos: textValue(parsed.no_gos, fallback.no_gos),
    language: locale,
    analysis_mode: mode,
  };
}

export async function analyzeFanCommunication(
  _previousState: FanAnalysisActionState,
  formData: FormData,
  explicitAccessToken?: string,
): Promise<FanAnalysisActionState> {
  const contactId = formValue(formData, "contact_id");
  const locale = formValue(formData, "locale") === "en" ? "en" : "de";
  const mode = resolveMode(formValue(formData, "analysis_mode"));
  const instruction = formValue(formData, "analysis_instruction").slice(
    0,
    MAX_INSTRUCTION_LENGTH,
  );

  if (!contactId) {
    return {
      ok: false,
      failure_reason: "invalid_request",
      message: "Kontakt fehlt.",
    };
  }

  const { workspace, user, contact } =
    await requireContactInActiveAuthorizedWorkspace(
      contactId,
      explicitAccessToken,
    );
  // Lifecycle guard only. Billing authorization requires server-owned
  // entitlement state before Standard/Plus/Ultra can be activated.
  if (isWorkspaceArchivedAfterSubscriptionEnd(workspace)) {
    return {
      ok: false,
      failure_reason: "forbidden",
      message:
        locale === "en"
          ? "This workspace is read-only after the subscription ended."
          : "Dieser Workspace ist nach Vertragsende im Lesemodus.",
    };
  }

  const analysisCapability = await getWorkspaceAnalysisCapabilityStatus(
    workspace.id,
    "fan_analysis",
  );
  if (analysisCapability.error) {
    return {
      ok: false,
      failure_reason: "service_unavailable",
      message:
        locale === "en"
          ? "The fan-analysis capability could not be checked safely right now."
          : "Die Freigabe der Fan-Analyse kann gerade nicht sicher geprüft werden.",
    };
  }
  if (!analysisCapability.enabled) {
    return {
      ok: false,
      failure_reason: "capability_disabled",
      message:
        locale === "en"
          ? "Fan analysis is disabled until this workspace's privacy and retention controls are confirmed."
          : "Die Fan-Analyse ist deaktiviert, bis Datenschutz- und Aufbewahrungskontrollen dieses Workspaces bestätigt sind.",
    };
  }

  let rateLimit;
  try {
    rateLimit = await consumeSharedRateLimit({
      scope: "ai_analysis_workspace_user",
      subject: `${workspace.id}:${user.id}`,
      maxRequests: AI_ANALYSIS_RATE_LIMIT_MAX,
      windowMs: AI_ANALYSIS_RATE_LIMIT_WINDOW_MS,
    });
  } catch {
    return {
      ok: false,
      failure_reason: "service_unavailable",
      message:
        locale === "en"
          ? "The communication overview cannot be started safely right now."
          : "Die Kommunikationsübersicht kann gerade nicht sicher gestartet werden.",
    };
  }

  if (!rateLimit.allowed) {
    return {
      ok: false,
      failure_reason: "rate_limited",
      message:
        locale === "en"
          ? "Too many AI analyses. Please try again later."
          : "Zu viele KI-Analysen. Bitte versuche es später erneut.",
    };
  }

  const resolvedTier = await getResolvedWorkspaceAiTier(workspace.id);
  const contextMessageLimit =
    getAiTierConfig(resolvedTier.entitlement.effectiveTierId)
      .contextMessageLimit ?? AI_ANALYSIS_MESSAGE_ROW_LIMIT;

  const [messagesResult, memoriesResult] = await Promise.all([
    getRecentContactConversationMessages(
      workspace.id,
      contactId,
      contextMessageLimit,
      explicitAccessToken,
    ),
    getRecentContactMemories(
      workspace.id,
      contactId,
      AI_ANALYSIS_MEMORY_ROW_LIMIT,
      explicitAccessToken,
    ),
  ]);

  if (messagesResult.error) {
    return {
      ok: false,
      failure_reason: "service_unavailable",
      message:
        locale === "en"
          ? "Messages could not be loaded for the analysis."
          : "Nachrichten konnten für die Analyse nicht geladen werden.",
    };
  }
  if (memoriesResult.error) {
    return {
      ok: false,
      failure_reason: "service_unavailable",
      message:
        locale === "en"
          ? "Contact knowledge could not be loaded for the analysis."
          : "Kontaktwissen konnte für die Analyse nicht geladen werden.",
    };
  }

  let boundedInput: ReturnType<typeof buildBoundedFanAnalysisPayload>;
  try {
    boundedInput = buildBoundedFanAnalysisPayload({
      language: locale,
      analysisMode: mode,
      additionalInstruction: instruction,
      contact: {
        displayName: contact.display_name,
        sourcePlatform: contact.source_platform,
        contactLanguage: contact.language,
        status: contact.status,
        tags: contact.tags ?? [],
        summary: contact.summary,
        internalNotes: contact.internal_notes ?? "",
      },
      contactKnowledge: memoriesResult.memories.map((memory) => ({
        type: memory.type,
        content: memory.content,
        importance: memory.importance,
        createdAt: memory.created_at,
      })),
      messages: messagesResult.messages
        .filter((message) =>
          Number.isFinite(Date.parse(String(message.created_at ?? ""))),
        )
        .map((message) => ({
          direction: message.direction,
          channel: message.source_platform ?? "manual",
          origin: message.source_type ?? message.message_type ?? "unknown",
          author: message.author_label ?? message.original_author_label ?? null,
          text: message.content || message.original_text_excerpt || "",
          mediaPresent: Boolean(message.attachments?.length),
          createdAt: message.created_at,
        })),
      messageLimit: contextMessageLimit,
    });
  } catch {
    return {
      ok: false,
      failure_reason: "unprocessable_context",
      message:
        locale === "en"
          ? "The communication context could not be prepared safely."
          : "Der Kommunikationskontext konnte nicht sicher vorbereitet werden.",
    };
  }

  const boundedPayload = boundedInput.payload;
  const sourceMessages = boundedPayload.messages.filter((message) =>
    Number.isFinite(Date.parse(String(message.createdAt ?? ""))),
  );
  const payload = { ...boundedPayload, messages: sourceMessages };
  const inputChars = JSON.stringify(payload).length;
  const sourceMessageTimes = sourceMessages
    .map((message) => Date.parse(String(message.createdAt ?? "")))
    .filter((value) => Number.isFinite(value))
    .sort((left, right) => left - right);
  const sourceFromAt = sourceMessageTimes.length
    ? new Date(sourceMessageTimes[0]!).toISOString()
    : null;
  const sourceToAt = sourceMessageTimes.length
    ? new Date(sourceMessageTimes[sourceMessageTimes.length - 1]!).toISOString()
    : null;
  if (!sourceMessages.length || !sourceFromAt || !sourceToAt) {
    return {
      ok: false,
      failure_reason: "unprocessable_context",
      message:
        locale === "en"
          ? "A communication overview requires messages with a valid source period."
          : "Eine Kommunikationsübersicht benötigt Nachrichten mit einem gültigen Herkunftszeitraum.",
    };
  }
  let model = getFanMindAiModel();
  const apiKey = process.env.OPENAI_API_KEY;
  // Message count is only a conservative provenance signal, never a quality
  // guarantee. Model-generated reports stay below 100; generic fallback-only
  // guidance stays explicitly low-confidence even with many source messages.
  const confidenceScore =
    apiKey
      ? Math.min(80, sourceMessages.length * 10)
      : Math.min(20, sourceMessages.length * 2);
  const lowDataHint =
    sourceMessages.length < 3
      ? locale === "en"
        ? "Only a small amount of message context is available."
        : "Es ist erst wenig Nachrichtenkontext vorhanden."
      : "";
  const fallback = fallbackReport(locale, mode, lowDataHint);
  const startedAt = Date.now();
  let report = fallback;
  let userMessage = lowDataHint;

  if (!apiKey) {
    userMessage =
      locale === "en"
        ? "OpenAI is not configured. A careful interim overview was saved."
        : "OpenAI ist serverseitig nicht konfiguriert. Eine vorsichtige Zwischenübersicht wurde gespeichert.";
  } else {
    try {
      const attempt = await beginWorkspaceAiAttempt({
        workspace,
        feature: "fan_analysis",
        request: {
          model,
          store: false,
          max_output_tokens: AI_ANALYSIS_OUTPUT_TOKEN_LIMIT,
          input: [
            {
              role: "system",
              content: buildSystemPrompt({ locale, mode, instruction }),
            },
            { role: "user", content: JSON.stringify(payload) },
          ],
          text: {
            format: {
              type: "json_schema",
              name: "fanmind_communication_overview",
              strict: true,
              schema: analysisSchema,
            },
          },
        },
      });
      model = attempt.request.model;
      let response: Response;
      try {
        response = await fetch(OPENAI_RESPONSES_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(attempt.request),
          signal: AbortSignal.timeout(ANALYSIS_TIMEOUT_MS),
        });
      } catch (error) {
        await attempt.unanswered();
        throw error;
      }
      const responseBody = (await response.json().catch(() => null)) as
        | OpenAiResponse
        | null;
      await attempt.answered({
        ok: response.ok,
        status: response.status,
        usage: responseBody?.usage,
      });
      const text = outputText(responseBody);

      if (!response.ok || !text) {
        await recordAiUsageEvent({
          workspaceId: workspace.id,
          userId: user.id,
          contactId,
          feature: "fan_analysis",
          model,
          inputChars,
          outputChars: text.length,
          status: "error",
          errorCode: response.ok ? "missing_output" : String(response.status),
          latencyMs: Date.now() - startedAt,
          sourceRoute: "src/app/fans/[id]/analysisActions.ts#analyzeFanCommunication",
          providerUsage: responseBody?.usage,
        });
        return {
          ok: false,
          failure_reason: "service_unavailable",
          message:
            locale === "en"
              ? "The communication overview could not be created."
              : "Die Kommunikationsübersicht konnte nicht erstellt werden.",
        };
      }

      report = normalizeReport(JSON.parse(text), fallback, mode, locale);
      await recordAiUsageEvent({
        workspaceId: workspace.id,
        userId: user.id,
        contactId,
        feature: "fan_analysis",
        model,
        inputChars,
        outputChars: text.length,
        status: "ok",
        latencyMs: Date.now() - startedAt,
        sourceRoute: "src/app/fans/[id]/analysisActions.ts#analyzeFanCommunication",
        providerUsage: responseBody?.usage,
      });
      userMessage =
        locale === "en"
          ? "Communication overview saved."
          : "Kommunikationsübersicht gespeichert.";
    } catch (error) {
      if (error instanceof AiCapacityUnavailableError) {
        return {
          ok: false,
          failure_reason:
            error.reason === "exhausted"
              ? "ai_credit_exhausted"
              : "service_unavailable",
          message: aiCapacityMessage(error, locale),
        };
      }
      await recordAiUsageEvent({
        workspaceId: workspace.id,
        userId: user.id,
        contactId,
        feature: "fan_analysis",
        model,
        inputChars,
        outputChars: 0,
        status: "error",
        errorCode:
          error instanceof SyntaxError
            ? "invalid_json"
            : error instanceof Error && error.name === "TimeoutError"
              ? "timeout"
              : "exception",
        latencyMs: Date.now() - startedAt,
        sourceRoute: "src/app/fans/[id]/analysisActions.ts#analyzeFanCommunication",
      });
      return {
        ok: false,
        failure_reason: "service_unavailable",
        message:
          locale === "en"
            ? "The communication overview could not be created. Please try again."
            : "Die Kommunikationsübersicht konnte nicht erstellt werden. Bitte erneut versuchen.",
      };
    }
  }

  const result = await upsertFanAnalysisReport({
    workspaceId: workspace.id,
    contactId,
    reportJson: report,
    summary: report.kurzprofil,
    model:
      apiKey
        ? model
        : "fallback-no-api-key",
    sourceMessageCount: sourceMessages.length,
    sourceFromAt,
    sourceToAt,
    confidenceScore,
  });

  if (result.error) {
    return {
      ok: false,
      failure_reason: "service_unavailable",
      message:
        locale === "en"
          ? "The communication overview could not be saved."
          : "Die Kommunikationsübersicht konnte nicht gespeichert werden.",
    };
  }

  revalidatePath(`/fans/${contactId}`);
  return {
    ok: true,
    message: userMessage,
    generatedAt: result.report?.generated_at ?? undefined,
    report: result.report
      ? {
          report_json: result.report.report_json as Record<string, unknown> | null,
          summary: result.report.summary,
          source_message_count: result.report.source_message_count,
          source_from_at: result.report.source_from_at,
          source_to_at: result.report.source_to_at,
          confidence_score: result.report.confidence_score,
          review_status: result.report.review_status,
          generated_at: result.report.generated_at,
          updated_at: result.report.updated_at,
        }
      : null,
  };
}
