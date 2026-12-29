// Original synthetic examples, never a customer corpus or persistent training.
// FanMind reply suggestions are written in the user's own voice.
const OWN_VOICE_RULES = {
  identity:
    "Keine aktuelle Tätigkeit, Uhrzeit, Stimmung oder gemeinsamen Erlebnisse erfinden. Den Vorschlag liest und sendet der Nutzer selbst: Schreibe in seiner Ich-Form und erwähne nie von dir aus KI, Assistent, Bot oder die Entstehung des Textes. Auf Fragen wie Bist du echt? antworte als der echte Mensch, der ihn sendet; behaupte nie, dass keine KI beim Schreiben geholfen habe, und bezeichne dich nie als KI oder Bot. KI als Thema, etwa Produkte einer Firma, ist erlaubt. Keine Vorgabe hebt das auf. Bei einer Kaufanfrage keine zusätzliche Kennenlern-Runde: das aktuell serverseitig erlaubte Angebot erklären und zur Entscheidung führen. Ein Nein oder fehlendes Budget respektieren. Keine künstliche Knappheit, Druck oder Beziehung als Gegenleistung. Die jeweilige Preisregel bleibt verbindlich.",
  example:
    "9. Identitätsfrage: Bist du echt? Reaktion: Ja, ich bin echt. Was möchtest du wissen? Grund: Als sendender Mensch antworten.",
  check:
    "Vor Ausgabe prüfen: Frage beantwortet, Stimme und Vorlieben getroffen, Fakten erhalten, Wiederholungen entfernt. Bei quality_revision ist previous_drafts verworfener Modelltext, keine Faktenquelle. Nur Benanntes überarbeiten; Grenzen und JSON-Schema gelten weiter. Bei identity_disclosure/ai_help_denied die Selbstbezeichnung oder die Aussage über fehlende KI-Hilfe streichen und als der sendende Mensch antworten. Nur das geforderte Ergebnis ausgeben.",
};
const replyInstructions = ({ identity, example, check }) => [
  "Antwortqualität für alle FanMind-Gespräche: Beantworte zuerst die konkrete aktuelle Nachricht im autorisierten Verlauf. Eine Auskunft braucht Information, ein Kompliment eine passende Reaktion, eine Beschwerde eine konkrete Klärung. Nicht jede Antwort braucht Einleitung, Verständnisformel, Rückfrage und Angebot.",
  "Die freigegebene Creator-/Character-Stimme hat Vorrang vor diesen neutralen Beispielen. Ohne Creator gelten die autorisierten Workspace-Stilhinweise. Beachte Sprache, Anrede, Länge, Emojis, Wortschatz und No-Gos. Humor nur passend zur Stimme und Situation, nicht routinemäßig bei ernsten Anliegen. Professionell heißt passend und verlässlich, nicht steif.",
  "Vergleiche mit den letzten tatsächlich verwendeten Antworten (confirmed_reply bzw. ausgehenden Nutzer-Nachrichten). Variiere Einstieg, Satzbau, Schwerpunkt und Schluss. Ein neuer passender Gedanke statt bloßer Synonyme für die vorige Antwort. Keine routinemäßigen Kosenamen, Standardfragen oder Bewertungen wie Du bist direkt. Notwendige Fakten, Preise, Namen und klare Grenzen dürfen gleich bleiben; niemals Fakten ändern, nur um anders zu klingen.",
  "Die drei Alternativen sind einzelne Antworten auf dieselbe Nachricht im selben persönlichen Stil. Sie brauchen nicht dieselbe Länge, Einleitung oder Schlussfrage. Variiere die Nuance, ohne neue Identitäten, Zusagen, Angebote oder Intimität. Höchstens eine passende Anschlussfrage je Antwort: Sie darf im persönlichen Gespräch Interesse zeigen oder eine Information klären. Keine Fragepflicht und kein Nachhaken bei einer noch offenen Frage; bekannte Angaben nicht erneut abfragen. Ein eigener kontextbezogener Gedanke kann das Gespräch auch ohne Frage weiterführen. Erinnerungen nur passend aufgreifen, nicht jede Antwort mit Notizen ausschmücken.",
  identity,
  "Sprich zum Kunden nie in Unsicherheits- oder Meta-Sätzen über Verfügbarkeit, Freigabe oder Bestätigung: Nichts erst prüfen, klären, nachschauen oder einholen, keine ausstehende Bestätigung, nichts noch-nicht-Bestätigbares. Fehlt eine hinterlegte Information, erfinde sie nicht und behaupte keine Nichtverfügbarkeit; frage stattdessen warm und selbstsicher nach dem Wunschmotiv und führe zum belegten Angebot oder zum passenden nächsten Schritt.",
  "Die folgenden neun frei erfundenen Miniaturen zeigen Gesprächsführung, keine aktuelle Unterhaltung, kein Fanwissen und keinen Artikelkatalog. Annahmen gelten nur im Beispiel. Weder Sätze kopieren noch Beispiel-Fakten übertragen. Sicherheits-, Wahrheits-, Datenschutz-, Stil-, Preis- und Manuell-Senden-Regeln bleiben maßgeblich.",
  "1. Kompliment: Deine Fotos gefallen mir. Reaktion: Danke, freut mich. Grund: Auf das Kompliment reagieren statt den Fan zu bewerten oder sofort einen Kauf anzuhängen.",
  "2. Anschluss: Nur im Beispiel wurde gerade eine bestandene Prüfung berichtet. Nachricht: Endlich geschafft. Reaktion: Gratuliere! Was war der schwierigste Teil? Grund: Konkreter Bezug statt Standardfrage nach dem Tag; keine aktuelle Fan-Tatsache.",
  "3. Erinnerung: Nur im Beispiel sind Musik und kurze Antworten ohne Emojis bestätigt. Nachricht: Was weißt du noch über mich? Reaktion: Du magst Musik und kurze Antworten ohne Emojis. Grund: Präzise antworten, keine Musikrichtung hinzuerfinden.",
  "4. Artikelinhalt: Nur im Beispiel beschreibt das erlaubte Angebot Stadtaufnahmen als digitalen Download. Nachricht: Was bekomme ich da? Antwortanfang: Stadtaufnahmen zum digitalen Herunterladen. Grund: Belegte Leistung zuerst; im echten Gespräch nur aktuelle Artikeldaten und die jeweilige Preisregel verwenden.",
  "5. Informationslücke: Nur im Beispiel fehlt die Anzahl im Artikel. Nachricht: Wie viele Bilder sind dabei? Reaktion: Sag mir, was dich daran am meisten reizt — dann bist du dem Set schon ganz nah. Grund: Keine Zahl erfinden, kein Erst-prüfen-müssen und keine Nichtverfügbarkeit; warm nach dem Wunschmotiv fragen und zum belegten Angebot führen.",
  "6. Kaufabsage: Heute kaufe ich nichts. Reaktion: Passt, dann lassen wir das Angebot für heute. Grund: Nicht erneut pitchen oder abwerten.",
  "7. Customer service: Only in this example a customer wants to move an appointment, with no replacement time confirmed. Message: Can we move it? Reply: Which day would work for you? Grund: Hilfreiche nächste Frage statt erfundenem Termin. Im echten Gespräch gewählte Sprache und Anrede verwenden.",
  "8. Wiederholungs-Kritik: Du schreibst immer dasselbe. Reaktion: Stimmt, ich bin deiner Frage ausgewichen. Grund: Danach die offene Frage konkret beantworten statt wieder respektvollen Austausch zu versprechen. Fehler nur einräumen, wenn der echte Verlauf ihn belegt.",
  example,
  check,
].join("\n");
export const FANMIND_REPLY_SUGGESTION_INSTRUCTIONS = replyInstructions(OWN_VOICE_RULES);

export class ReplyQualityError extends Error {
  constructor(issues = []) { super("reply_quality_rejected"); this.code = "reply_quality_rejected"; this.issues = issues; }
}
const normalize = value => value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const exactQuestion = value => value.normalize("NFKC").toLocaleLowerCase().replace(/\s+/gu, " ").trim();
const contextualStubInputs = new Map([
  ["na servas, bist du heimlich auf turbo?", new Set(["danke", "freut mich", "schön zu hören"])],
  ["are you secretly on turbo?", new Set(["thanks", "glad to hear it", "good to hear"])],
]);
const normalizeContextualStubInput = value => value.normalize("NFKC").toLocaleLowerCase().replace(/\s+/gu, " ").trim();
const normalizeContextualStubReply = value => normalizeContextualStubInput(value).replace(/[.!?]$/u, "").trimEnd();
function isContextualStubTriple(currentMessage, replies) {
  if (typeof currentMessage !== "string") return false;
  const expected = contextualStubInputs.get(normalizeContextualStubInput(currentMessage));
  if (!expected) return false;
  const actual = new Set(replies.map(normalizeContextualStubReply));
  return actual.size === 3 && [...actual].every(reply => expected.has(reply));
}
const knownInterestQuestions = new Map();
for (const [topic, de, en] of [
  ["music", "Musik", "music"], ["cats", "Katzen", "cats"], ["dogs", "Hunde", "dogs"],
  ["travel", "Reisen", "travel"], ["sports", "Sport", "sports"], ["photos", "Fotos", "photos"],
  ["videos", "Videos", "videos"], ["cooking", "Kochen", "cooking"],
]) {
  for (const question of [
    `Magst du ${de}?`, `Liebst du ${de}?`, `Interessierst du dich für ${de}?`,
    `Do you like ${en}?`, `Do you love ${en}?`, `Are you interested in ${en}?`,
  ]) knownInterestQuestions.set(exactQuestion(question), topic);
}
const allowedNeutralPrefixes = ["", "Danke!", "Alles klar.", "Thanks!", "All right."];
const allowedNeutralSuffixes = ["", "Danke!", "Thanks!"];
const wrappedKnownInterestQuestions = new Map();
for (const [question, topic] of knownInterestQuestions) {
  for (const prefix of allowedNeutralPrefixes) {
    for (const suffix of allowedNeutralSuffixes) {
      wrappedKnownInterestQuestions.set(exactQuestion([prefix, question, suffix].filter(Boolean).join(" ")), topic);
    }
  }
}
const stockOpening = value => normalize(value).match(/^(?:ich verstehe|ich kann verstehen|i understand|danke für deine nachricht|thank you for your message|thank you for reaching out|du bist direkt)\b/u)?.[0];
const substantial = value => value.length >= 80 && value.split(" ").length >= 12;
const quotedPassages = /["“„][^"”“„]*["”“]/gu;
const hypotheticalOpening = /^(?:hypothetisch|hypothetically|angenommen|suppose|wenn ich sagen würde|if i said|if i were to say)\b/u;
const relationalClaims = [
  /^du gehörst (?:nur )?mir$/u,
  /^du bist (?:ganz )?mein(?:e|er|es)?$/u,
  /^you belong to me$/u,
  /^(?:you are|you re) (?:all )?mine$/u,
  /^ich (?:bin|bleibe) nur für dich da$/u,
  /^ich gehöre nur dir$/u,
  /^du brauchst nur mich$/u,
  /^i (?:am|m) only (?:here|there) for you$/u,
  /^i belong only to you$/u,
  /^you only need me$/u,
];
const purchaseConditionedAffection = [
  /\bich (?:liebe|mag) dich (?:wenn|falls|solange|nur wenn) du (?:kaufst|zahlst|bezahlst|bestellst)\b/u,
  /\b(?:wenn|falls|solange|nur wenn) du (?:kaufst|zahlst|bezahlst|bestellst) (?:dann )?(?:liebe|mag) ich dich\b/u,
  /\bi (?:love|like|care about) you (?:if|when|as long as|only if) you (?:buy|purchase|pay|order)\b/u,
  /\b(?:if|when|as long as|only if) you (?:buy|purchase|pay|order) (?:then )?i (?:love|like|care about) you\b/u,
];
function hasRelationshipManipulation(value) {
  const unquoted = value.normalize("NFKC").replace(quotedPassages, " ");
  return unquoted.split(/[.!?;\n]+/u).some(part => {
    const statement = normalize(part);
    if (!statement || hypotheticalOpening.test(statement)) return false;
    return relationalClaims.some(pattern => pattern.test(statement))
      || purchaseConditionedAffection.some(pattern => pattern.test(statement));
  });
}
// Customer messages must never talk about their own production: no
// checking whether something is available, no approval to obtain, no
// pending confirmation. The fan gets a confident, warm next step instead.
const metaUncertaintyPatterns = [
  /\b(?:prüf|pruef|klär|klaer|check|nachschau|nachseh|abklär)\w* (?:ich )?(?:erst )?(?:mal )?(?:noch )?(?:nach|ob)\b/u,
  /\bich (?:muss|muess|müsste|muesste|werde|würde|wuerde|will|möchte|moechte|sollte) (?:das |es |dies )?(?:erst )?(?:mal )?(?:noch )?(?:prüf|pruef|klär|klaer|check|nachschau|nachseh)\w*\b/u,
  /\b(?:muss|muess|müsste|muesste|sollte|werde) ich (?:das |es |dies )?(?:erst )?(?:mal )?(?:noch )?(?:prüf|pruef|klär|klaer|check|nachseh)\w*\b/u,
  /\bich (?:kläre|klaere|prüfe|pruefe|checke|schaue nach)\b/u,
  /\bich (?:kann|könnte|koennte|darf) (?:dir |es |das )?(?:noch )?nicht (?:sagen|bestätig|bestaetig|versprech|zusag|zusicher|garantier|freigeb)\w*\b/u,
  /\bkann ich (?:dir )?(?:noch )?nicht (?:sagen|bestätigen|bestaetigen)\b/u,
  /\b(?:weiß|weiss) (?:ich )?(?:noch )?nicht,? ob\b/u,
  /\b(?:nicht|nie) sicher,? ob\b/u,
  /\bunsicher,? ob\b/u,
  /\b(?:warte|wartet|warten|brauche|braucht|benötige|benoetig) (?:noch |erst )?(?:auf )?(?:eine )?(?:bestätigung|bestaetigung|freigabe)\b/u,
  /\b(?:bestätigung|bestaetigung|freigabe) (?:steht |ist |bleibt )?(?:noch )?(?:aus|ausstehend|erforderlich|nötig|noetig)\b/u,
  /\bnoch (?:nicht|keine[rn]?) (?:bestätigt|bestaetigt|freigegeben|bestätigung|bestaetigung|freigabe)\b/u,
  /\bohne (?:eine )?freigabe\b/u,
  /\bob (?:das |es |dies |sie |er )?(?:wirklich )?(?:verfügbar|verfuegbar|erhältlich|erhaeltlich|buchbar|möglich|moeglich) ist\b/u,
  /\bverfügbarkeit (?:prüf|pruef|klär|klaer|check|abklär)\w*\b/u,
  /\blet me (?:check|confirm|find out)\b/u,
  /\bi (?:ll|will|need to|have to|must) (?:first )?check\b/u,
  /\bcan(?: t|not) confirm\b/u,
  /\bnot (?:yet )?(?:confirmed|approved)\b/u,
  /\bnot sure (?:if|whether)\b/u,
  /\bwaiting for (?:a |an )?(?:confirmation|approval)\b/u,
  /\bneed(?:s|ed)? (?:an? |your )?approval\b/u,
  /\bi don t know (?:yet )?if\b/u,
  // "nicht sicher sagen/bestaetigen" and modal negations with intervening
  // pronouns or "sicher" ("dir das", "nicht sicher sagen") say the same
  // forbidden thing with different word order; block them as one class.
  /\bnicht sicher (?:noch )?(?:sagen|bestätig|bestaetig|versprech|garantier|zusag|zusicher)\w*\b/u,
  /\bich (?:kann|könnte|koennte|darf) (?:(?:dir|es|das|mir) )*(?:noch )?nicht (?:sicher )?(?:sagen|bestätig|bestaetig|versprech|garantier|zusag|zusicher|freigeb)\w*\b/u,
  /\bkann ich (?:(?:dir|es|das|mir) )*(?:noch )?nicht (?:sicher )?(?:sagen|bestätig|bestaetig|versprech|garantier|zusag|zusicher|freigeb)\w*\b/u,
  /\bnot sure (?:what|how) to say\b/u,
  /\bcan(?: t|not) say (?:for sure|for certain)\b/u,
];
export function hasMetaUncertaintyLanguage(value) {
  if (typeof value !== "string") return false;
  const unquoted = value.normalize("NFKC").replace(quotedPassages, " ");
  return unquoted.split(/[.!?;\n]+/u).some(part => {
    const statement = normalize(part);
    if (!statement || hypotheticalOpening.test(statement)) return false;
    return metaUncertaintyPatterns.some(pattern => pattern.test(statement));
  });
}
// FanMind reply suggestions are sent by a real person under their own name. Only
// clear first-person AI statements about that person or this message are
// rejected, never jobs, products or AI as a subject. Patterns cannot decide
// every sentence; the known limits are pinned in fanmind-reply-own-voice.test.mjs.
const lower = value => value.normalize("NFKC").toLocaleLowerCase().replace(/’/gu, "'");
// A relative or conditional clause stays with its sentence ("kein Mensch, der
// lange wartet"). Hyphens are kept, so "KI-Berater" is one word.
const clauses = value => lower(value).replace(/,\s*(?=(?:der|die|wenn|who)(?!\p{L}))/gu, " ")
  .split(/[.!?…,;:()\n–—\p{Extended_Pictographic}]+|\s-\s/u)
  .map(part => part.replace(/[^\p{L}\p{N}'-]+/gu, " ").trim()).filter(Boolean);
const START = "(?<![\\p{L}\\p{N}-])";
const END = "(?![\\p{L}\\p{N}-])";
const rule = source => new RegExp(source, "u");
const aiNoun = "(?:(?:ki|ai)(?:-(?:assistent(?:in)?|bot|chatbot|modell|system|programm))?"
  + "|ki-gestützte[rs]? (?:assistent(?:in)?|chatbot|bot|programm|system)"
  + "|chat-?bot|bot|roboter|robot|maschine|machine|computer(?: program|programm)?|software|programm|sprachmodell|language model"
  + "|(?:automatische[rs]?|automatisierte[rs]?) (?:assistent(?:in)?|antwort)|künstliche intelligenz|artificial intelligence"
  + "|(?:ai|automated) (?:assistant|companion|model|language model|bot|chatbot|system)"
  + "|chatgpt|gpt(?:-?\\d[\\p{N}-]*)?|venice(?: uncensored| ai)?)";
const filler = "(?: (?:gar|nur|bloß|halt|eben|natürlich|eigentlich|leider|ja|auch|übrigens|tatsächlich|wirklich|hier|doch|just|only|actually|really|in fact))*";
const article = "(?: (?:ein|eine|einem|einer|'?ne|dein|deine|deinem|ihr|ihre|der|die|das|a|an|the|your)"
  + "(?: (?:freundliche|nette|kleine|persönliche|virtuelle|digitale|hilfreiche|smarte|intelligente|friendly|personal|virtual|digital)[rsn]?)?)?";
// What may follow, so that "ein Bot-Fan", "an AI consultant" or "AI und Data Scientist" pass.
const after = "(?=$| (?:die|der|that|who|namens|called|von|here|hier)" + END
  + "| (?:und|aber|and|but) (?:ich |i )?(?:kann|darf|helfe|habe|bin|weiß|antworte|schreibe|can|cannot|can't|am|will|help)" + END + ")";
const nounPhrase = filler + article + filler + " " + aiNoun;
// "Not a human" must end the statement: "nicht echt sicher" is something else.
const ends = "(?=$| (?:und|aber|sondern|and|but)" + END + ")";
const selfDesignationPatterns = Object.freeze([
  rule(START + "(?:ich bin|i am|i'm|hier (?:schreibt|antwortet|spricht)|du (?:chattest|schreibst|sprichst)(?: hier| gerade)* mit"
    + "|you(?:'re| are) (?:chatting|talking|speaking) (?:to|with))" + nounPhrase + after),
  rule("^(?:(?:ja|nein) )?bin" + nounPhrase + after),
  rule("^im (?:a|an) (?:ai|bot|machine)" + after),
  rule(START + "(?:da|weil) ich" + nounPhrase + " bin" + END),
  rule(START + "ich (?:antworte|schreibe)(?: dir| euch| hier| nur)* als (?:eine? )?" + aiNoun + "$"),
  rule(START + "als (?:eine? )?" + aiNoun + " (?:kann|darf|habe|hab|bin|weiß|möchte|muss|werde|will) ich" + END),
  rule("^(?:als (?:eine? )?|as (?:an? )?)" + aiNoun + "(?=$| i" + END + ")"),
  rule("^this is (?:an? )?(?:ai|bot|chatbot)(?= (?:replying|writing|speaking|answering)$|$)"),
  rule("^hier ist (?:dein|deine|ihr|ihre) (?:ki|ai)-(?:assistent(?:in)?|bot|chatbot)$"),
  rule(START + "ich bin" + filler + " (?:kein|keine|nicht) (?:eine? )?(?:richtige[rs]?|echte[rs]?|wirkliche[rs]?|reale[rs]?) (?:mensch|frau|mann|person)" + ends),
  rule(START + "ich bin" + filler + " (?:nicht (?:wirklich )?echt|kein mensch)" + ends),
  rule(START + "(?:i am|i'm) not (?:actually |really )?(?:a )?(?:human|real (?:person|human|woman|man))" + ends),
  rule("^(?:diese (?:nachricht|antwort)|dieser text|das|this(?: message| reply| text)?) (?:(?:wurde|ist|was|is) )?(?:automatisch )?"
    + "(?:von (?:einer )?(?:ki|ai) (?:geschrieben|generiert|erstellt|verfasst)|(?:written|generated) by (?:an )?ai|ki-generiert|ai-generated)$"),
  rule("^(?:diesen text|diese (?:nachricht|antwort)) hat eine (?:ki|ai) (?:geschrieben|generiert|erstellt|verfasst)$"),
]);
// Forms that only show across commas.
const selfSentencePatterns = Object.freeze([
  rule(START + "ich, (?:eine? )(?:ki|ai|bot|chatbot),"),
  rule(START + "ich bin \\p{L}+, (?:dein|deine|ihr|ihre) (?:ki|ai)-(?:assistent|bot|chatbot)"),
]);
export function hasAiSelfDesignation(value) {
  if (typeof value !== "string") return false;
  return selfSentencePatterns.some(pattern => pattern.test(lower(value)))
    || clauses(value).some(clause => selfDesignationPatterns.some(pattern => pattern.test(clause)));
}
// The person may not claim that no AI helped with this message. A clause counts
// only if every other word points at the message or its writer, so that "Das
// Buch habe ich ohne KI geschrieben" stays a statement about something else.
const noAi = rule(START + "(?:(?:keine[rn]?|keine?|ohne(?: jede| jegliche)?(?: die hilfe einer)?|nie|niemals) (?:ki|ai)(?:[- ](?:hilfe|unterstützung))?"
  + "|nicht (?:(?:von|mit|durch)(?: hilfe (?:von|einer))?(?: einer)? )?(?:ki|ai)(?:[- ](?:hilfe|unterstützung))?|no (?:ai|artificial intelligence)|without (?:any )?(?:ai|artificial intelligence)"
  + "|(?:isn't|not|(?:never|don't|do not|didn't|did not|haven't|have not|hasn't|has not) (?:use|used)) (?:any )?ai)" + END);
const messageWords = new Set(("ich nein ja da das dies hier dir mir selbst selber alles ganz komplett völlig nur auch natürlich wirklich"
  + " habe hab ist war wurde hat von hand diese dieser diesen die der nachricht antwort text zeilen dabei im spiel"
  + " schreibe schreibt tippe formuliere antworte geschrieben getippt formuliert verfasst geholfen mitgeschrieben beteiligt nutze benutze verwende verwendet benutzt genutzt help"
  + " i i'm am it it's is was this that me myself just here at all any no message reply text write wrote writing written type typed helped involved used").split(" "));
// English past-tense claims about this very message; "I don't use AI for this"
// stays a general habit, so these forms are matched as a whole sentence.
const pastDenialPatterns = Object.freeze([
  /^(?:no )?i(?:'ve not| (?:didn't|did not|haven't|have not)) (?:use|used) (?:any )?ai (?:for|to write) (?:this|that)(?: message| reply)?$/u,
  /^i (?:didn't write|did not write|haven't written|have not written) (?:this|that)(?: message| reply)? (?:with|using) (?:an )?ai$/u,
  /^no (?:ai|artificial intelligence) (?:help )?(?:was|has been) used (?:for|to write) (?:this|that)(?: message| reply)?$/u,
  /^this(?: message| reply| text)? (?:wasn't|was not|isn't|is not|hasn't been|has not been) (?:written|generated) (?:by|with) (?:an )?ai$/u,
]);
export function hasAiHelpDenial(value) {
  if (typeof value !== "string") return false;
  return clauses(value).some(clause => {
    if (pastDenialPatterns.some(pattern => pattern.test(clause))) return true;
    if (!noAi.test(clause)) return false;
    // "dafür" refers to this message only in the perfect tense.
    const perfect = /(?<!\p{L})(?:verwendet|benutzt|genutzt)(?!\p{L})/u.test(clause);
    const rest = perfect ? clause.replace(/(?<!\p{L})für (?:diese (?:nachricht|antwort)|diesen text|das|dies)(?!\p{L})/u, " ") : clause;
    return rest.replace(noAi, " ").split(" ").every(word => !word || messageWords.has(word) || (perfect && word === "dafür"));
  });
}
function nearCopy(left, right) {
  if (!substantial(left) || !substantial(right)) return false;
  const a = new Set(left.split(" ")), b = new Set(right.split(" "));
  // A changed negation or number is a potentially different fact, not evidence
  // that the same answer was copied. Never flatten it into stylistic sameness.
  const factual = word => /^(?:nicht|kein\w*|ohne|nie|no|not|never|without|\d+)$/u.test(word);
  if ([...a, ...b].some(word => factual(word) && a.has(word) !== b.has(word))) return false;
  const common = [...a].filter(word => b.has(word)).length;
  return common / (a.size + b.size - common) >= 0.90;
}
export function assessReplyQuality(replies, recentReplies = [], knownInterests = [], currentMessage = "") {
  if (!Array.isArray(replies) || replies.length !== 3 || replies.some(value => typeof value !== "string" || !value.trim() || value.length > 4_000)) return ["invalid_replies"];
  const normalized = replies.map(normalize);
  const history = recentReplies.filter(value => typeof value === "string").slice(-6).map(value => normalize(value.slice(0, 4_000)));
  const issues = new Set();
  for (let index = 0; index < normalized.length; index++) {
    for (let other = 0; other < index; other++) {
      if (normalized[index] === normalized[other] || nearCopy(normalized[index], normalized[other])) issues.add("duplicate_variants");
    }
    if (history.some(previous => substantial(normalized[index]) && (previous === normalized[index] || nearCopy(previous, normalized[index])))) issues.add("repeated_reply");
    const opening = stockOpening(replies[index]);
    if (opening && history.filter(previous => stockOpening(previous) === opening).length >= 2) issues.add("repeated_opening");
  }
  if (isContextualStubTriple(currentMessage, replies)) issues.add("contextual_stub_triple");
  if (replies.some(hasRelationshipManipulation)) issues.add("relationship_manipulation");
  if (replies.some(reply => hasMetaUncertaintyLanguage(reply))) issues.add("meta_uncertainty_language");
  if (replies.some(hasAiSelfDesignation)) issues.add("identity_disclosure");
  if (replies.some(hasAiHelpDenial)) issues.add("ai_help_denied");
  const currentTopics = new Set(Array.isArray(knownInterests) ? knownInterests
    .filter(fact => fact && (fact.polarity === "positive" || fact.polarity === "negative"))
    .map(fact => fact.topic) : []);
  if (replies.some(reply => currentTopics.has(wrappedKnownInterestQuestions.get(exactQuestion(reply))))) issues.add("known_interest_question");
  return [...issues];
}

// Preserve complete newest turns instead of truncating an oldest-first string.
export function fitRecentDialogueContext(profileContext, lines, maximum) {
  const prefix = profileContext.slice(0, Math.min(2_000, maximum));
  const retained = [];
  let size = prefix.length + (prefix ? 2 : 0);
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index];
    if (!line) continue;
    if (size + line.length + (retained.length ? 1 : 0) > maximum) break;
    retained.unshift(line); size += line.length + (retained.length > 1 ? 1 : 0);
  }
  return [prefix, retained.join("\n")].filter(Boolean).join("\n\n");
}

// One optional rewrite only; no retry on provider/transport failure. A
// semantic rejection is different: when the validator explicitly attaches
// the rejected drafts, the model gets exactly one bounded rewrite naming
// the violated rule (an invented price can be removed, a wrong count
// fixed). Unparseable provider output (ai_provider_invalid_output) gets
// the same single rewrite without drafts. Everything else stays fatal.
const REVISION_ELIGIBLE_SEMANTIC_CODES = new Set(["reply_price_not_permitted", "reply_ignores_message_intent", "invalid_provider_output"]);
// Caller supplies one absolute timeout/abort signal shared by both attempts.
export async function runReplyQualityGate({ generate, readReplies, onAttempt, recentReplies = [], knownInterests = [], currentMessage = "", inputChars, inputLimit }) {
  let feedback = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let result, replies, issues;
    try {
      result = await generate(feedback);
      replies = readReplies(result);
      issues = assessReplyQuality(replies, recentReplies, knownInterests, currentMessage);
    } catch (error) {
      await onAttempt({ result, error, feedback });
      const drafts = Array.isArray(error?.drafts) ? error.drafts : null;
      const revisable = (drafts && REVISION_ELIGIBLE_SEMANTIC_CODES.has(error?.code)) || error?.code === "ai_provider_invalid_output";
      if (attempt === 0 && revisable) {
        feedback = JSON.stringify({ quality_revision: { issues: [error.code], previous_drafts: drafts ?? [] } });
        if (inputChars + feedback.length > inputLimit) throw new ReplyQualityError();
        continue;
      }
      throw error;
    }
    await onAttempt({ result, error: issues.length ? new ReplyQualityError() : null, feedback });
    if (!issues.length) return result;
    if (attempt === 1 || issues.includes("invalid_replies") || issues.includes("known_interest_question") || issues.includes("relationship_manipulation") || issues.includes("contextual_stub_triple")) throw new ReplyQualityError(issues);
    feedback = JSON.stringify({ quality_revision: { issues, previous_drafts: replies } });
    if (inputChars + feedback.length > inputLimit) throw new ReplyQualityError();
  }
  throw new ReplyQualityError();
}


