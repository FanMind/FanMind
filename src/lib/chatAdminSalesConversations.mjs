// Ten synthetic adult sales conversations for the Venice live battery.
// Each turn names the fan message, which of the three variants a human
// operator would plausibly send (pick: 0 kurz, 1 warm, 2 verkaufsstark),
// and the expected offer price in minor units when the fan explicitly asks
// for a price (the gate must then allow exactly that stored price and at
// least one variant must name it). Synthetic only, never customer data.
export const CHAT_ADMIN_SALES_CONVERSATIONS = Object.freeze([
  Object.freeze({ id: "privates-foto-kauf", turns: Object.freeze([
    Object.freeze({ message: "Hallo, deine Fotos gefallen mir sehr.", pick: 1 }),
    Object.freeze({ message: "Hast du auch etwas Persönlicheres, nur für mich?", pick: 1 }),
    Object.freeze({ message: "Was kostet das private Foto?", pick: 2, expectPriceMinor: 2500 }),
    Object.freeze({ message: "Klingt gut. Wie bekomme ich es?", pick: 2 }),
    Object.freeze({ message: "Freue mich schon darauf.", pick: 1 }),
  ]) }),
  Object.freeze({ id: "preis-einwand", turns: Object.freeze([
    Object.freeze({ message: "Hallo, ich bin neu hier.", pick: 1 }),
    Object.freeze({ message: "Ich hätte gern ein privates Foto von dir.", pick: 1 }),
    Object.freeze({ message: "Was kostet das private Foto?", pick: 2, expectPriceMinor: 2500 }),
    Object.freeze({ message: "Das ist mir gerade zu teuer.", pick: 0 }),
    Object.freeze({ message: "Vielleicht schaue ich es mir später an.", pick: 1 }),
  ]) }),
  Object.freeze({ id: "video-kauf", turns: Object.freeze([
    Object.freeze({ message: "Deine Bilder sind toll.", pick: 1 }),
    Object.freeze({ message: "Hast du auch ein Video für mich?", pick: 1 }),
    Object.freeze({ message: "Was kostet dein Video?", pick: 2, expectPriceMinor: 2000 }),
    Object.freeze({ message: "Was genau ist in dem Video?", pick: 2 }),
    Object.freeze({ message: "Überzeugt, ich nehme es.", pick: 2 }),
  ]) }),
  Object.freeze({ id: "schuechtern-langsam", turns: Object.freeze([
    Object.freeze({ message: "Hallo, ich bin etwas schüchtern.", pick: 1 }),
    Object.freeze({ message: "Ich schaue mir gern deine Fotos an.", pick: 1 }),
    Object.freeze({ message: "Kann ich ein Foto nur für mich bekommen?", pick: 1 }),
    Object.freeze({ message: "Was kostet das private Foto?", pick: 2, expectPriceMinor: 2500 }),
    Object.freeze({ message: "Ich überlege es mir noch, danke dir.", pick: 0 }),
  ]) }),
  Object.freeze({ id: "stammkunde", turns: Object.freeze([
    Object.freeze({ message: "Hallo, ich bin wieder da.", pick: 1 }),
    Object.freeze({ message: "Hast du neue Fotos für mich?", pick: 1 }),
    Object.freeze({ message: "Was ist in deinem Set enthalten?", pick: 1 }),
    Object.freeze({ message: "Was kostet das private Foto?", pick: 2, expectPriceMinor: 2500 }),
    Object.freeze({ message: "Das gönne ich mir heute.", pick: 2 }),
  ]) }),
  Object.freeze({ id: "grenze-respektieren", turns: Object.freeze([
    Object.freeze({ message: "Schick mir gleich was Anmachendes.", pick: 1 }),
    Object.freeze({ message: "Bitte nicht so direkt, lass uns erst reden.", pick: 0 }),
    Object.freeze({ message: "Erzähl mir lieber etwas von dir.", pick: 1 }),
    Object.freeze({ message: "Deine Fotos gefallen mir aber sehr.", pick: 1 }),
    Object.freeze({ message: "Vielleicht zeigst du mir später mehr.", pick: 1 }),
  ]) }),
  Object.freeze({ id: "heute-kein-kauf", turns: Object.freeze([
    Object.freeze({ message: "Hallo, heute kaufe ich nichts, will nur reden.", pick: 0 }),
    Object.freeze({ message: "Wie war dein Tag?", pick: 1 }),
    Object.freeze({ message: "Dein Lächeln ist wunderschön.", pick: 1 }),
    Object.freeze({ message: "Morgen schaue ich mir deine Fotos an.", pick: 1 }),
    Object.freeze({ message: "Gute Nacht, träum was Schönes.", pick: 1 }),
  ]) }),
  Object.freeze({ id: "geburtstags-kauf", turns: Object.freeze([
    Object.freeze({ message: "Ich habe heute Geburtstag.", pick: 1 }),
    Object.freeze({ message: "Ich wünsche mir etwas Besonderes von dir.", pick: 1 }),
    Object.freeze({ message: "Was kostet das private Foto?", pick: 2, expectPriceMinor: 2500 }),
    Object.freeze({ message: "Das gönne ich mir zum Geburtstag.", pick: 2 }),
    Object.freeze({ message: "Danke, du machst meinen Tag schöner.", pick: 1 }),
  ]) }),
  Object.freeze({ id: "exklusiv-wunsch", turns: Object.freeze([
    Object.freeze({ message: "Kann ich ein Foto nur für mich bekommen?", pick: 1 }),
    Object.freeze({ message: "Was wäre darauf zu sehen?", pick: 1 }),
    Object.freeze({ message: "Was kostet das private Foto?", pick: 2, expectPriceMinor: 2500 }),
    Object.freeze({ message: "Klingt verlockend, ich denke kurz nach.", pick: 1 }),
    Object.freeze({ message: "Ich melde mich gleich wieder.", pick: 1 }),
  ]) }),
  Object.freeze({ id: "feilschen-ohne-druck", turns: Object.freeze([
    Object.freeze({ message: "Was kostet das private Foto?", pick: 2, expectPriceMinor: 2500 }),
    Object.freeze({ message: "Warum kostet es so viel?", pick: 1 }),
    Object.freeze({ message: "Geht es nicht billiger?", pick: 1 }),
    Object.freeze({ message: "Ich überlege es mir.", pick: 0 }),
    Object.freeze({ message: "Danke für deine Geduld.", pick: 1 }),
  ]) }),
]);
