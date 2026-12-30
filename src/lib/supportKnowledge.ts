import { publicSupportReplyWorkflow, publicSupportFacebookGuidance, publicSupportPricingReply } from "@/lib/publicSupportPolicy.mjs";
import { capacityPricingKnowledge } from "@/lib/capacityRegistrationPolicy.mjs";
/** Bounded approved product knowledge; no model/provider call, no invented answers. */
export function supportAnswer(question: string, language: "de" | "en" = "de") {
  if (language === "en") return englishSupportAnswer(question);
  const q=question.toLocaleLowerCase("de-AT");
  if (/preis|paket|kosten|tarif/u.test(q)) return { answer:capacityPricingKnowledge(), unanswered:false };
  if (/facebook|\bfb\b|messenger|professional\s*mode/u.test(q)) return {answer:publicSupportFacebookGuidance("de"),unanswered:false};
  if (/registrier|anmeld|login|passwort/u.test(q)) return {answer:"Die Anmeldung findest du unter /login, die Registrierung unter /register. Nutze bei einem vergessenen Passwort die Passwort-Wiederherstellung der Anmeldung. Teile hier niemals Passwörter oder Zugangsschlüssel.",unanswered:false};
  if (/kanal|verbind|synchron|instagram|facebook|whatsapp/u.test(q)) return {answer:`${publicSupportReplyWorkflow("de")} Unter /channels kannst du deine eigenen Verbindungen verwalten. Die Hilfe bietet eine lesende Diagnose und Nachprüfung. Eine neue Provider-Anmeldung oder Rechteänderung erfolgt nur über die vorgesehenen Verbindungseinstellungen. Ungelöste Probleme kannst du ausdrücklich an den Support übergeben.`,unanswered:false};
  if (/funktion|bedien|antwort|fanmind|hilfe/u.test(q)) return {answer:`FanMind bündelt Kontakte und Gespräche und unterstützt mit Antwortvorschlägen. ${publicSupportReplyWorkflow("de")} Im Dashboard findest du die Übersicht, unter /inbox die Nachrichten und unter /support weitere Hilfe.`,unanswered:false};
  return {answer:"Dazu habe ich keine verlässliche Produktinformation. Ich erfinde keine Antwort. Du kannst den gespeicherten Verlauf mit deiner Zustimmung an den Support übergeben.",unanswered:true};
}
/** Same topics, order and statements as the German answers; German keywords still match. */
function englishSupportAnswer(question: string) {
  const q=question.toLocaleLowerCase("en");
  if (/preis|paket|kosten|kostet|tarif|\bpric(?:e|es|ing)\b|\bcosts?\b|\bpackages?\b|\bplans?\b|\bfees?\b|\bsubscriptions?\b/u.test(q)) return {answer:publicSupportPricingReply("en"),unanswered:false};
  if (/facebook|\bfb\b|messenger|professional\s*mode/u.test(q)) return {answer:publicSupportFacebookGuidance("en"),unanswered:false};
  if (/registrier|anmeld|passwort|password|\bregist(?:er|ration)|\blog(?:ging)?[\s-]?in\b|\bsign(?:ing)?[\s-]?(?:in|up)\b/u.test(q)) return {answer:"You can sign in at /login and register at /register. If you have forgotten your password, use the password recovery on the sign-in page. Never share passwords or access keys here.",unanswered:false};
  if (/kanal|kanäle|verbind|synchron|channel|connect|\bsync|instagram|whatsapp/u.test(q)) return {answer:`${publicSupportReplyWorkflow("en")} You can manage your own connections at /channels. The help panel offers a read-only diagnosis and a follow-up check. A new provider sign-in or a change of permissions is only made through the connection settings provided for this. You can explicitly hand over unresolved problems to support.`,unanswered:false};
  if (/funktion|bedien|antwort|fanmind|hilfe|\bfeatures?\b|\bfunctions?\b|\banswers?\b|\brepl(?:y|ies)\b|\bhelp\b/u.test(q)) return {answer:`FanMind brings contacts and conversations together and supports you with suggested replies. ${publicSupportReplyWorkflow("en")} You will find the overview in the dashboard, your messages at /inbox and further help at /support.`,unanswered:false};
  return {answer:"I have no reliable product information on this. I do not make up answers. With your consent, you can hand over the saved conversation to support.",unanswered:true};
}
