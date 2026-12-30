import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt } from "@/lib/workspaceCopy";

export function ChannelConnectionSteps({ name, locale }: { name: string; locale: FanMindLanguage }) {
  return <div aria-label={`${wt(locale, "So verbindest du")} ${name}`}>
    <ol>
      <li>{wt(locale, "Wähle „Verbinden“ in deinem FanMind-Account.")}</li>
      <li>{wt(locale, "Melde dich auf der offiziellen Seite von {name} an und bestätige den Zugriff.").replace("{name}", name)}</li>
      <li>{wt(locale, "Du kehrst zu FanMind zurück. Hier siehst du dein verbundenes Konto und den verfügbaren Nachrichtenabruf.")}</li>
    </ol>
    <p>{wt(locale, "Benutzername, Passwort und eine zusätzliche Anmeldebestätigung gibst du direkt bei {name} ein. FanMind erhält dein Plattform-Passwort nicht. Wenn du dort bereits angemeldet bist, kann die erneute Passworteingabe entfallen.").replace("{name}", name)}</p>
  </div>;
}
