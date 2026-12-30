import type {CSSProperties} from "react";
import {redirect} from "next/navigation";
import {supportCustomer} from "@/lib/supportContinuityServer";
import {DocumentLanguage} from "@/components/DocumentLanguage";
import {getSupabaseServerUser} from "@/lib/supabase/server";
import {st} from "@/lib/settingsCopy";
import {resolveWorkspaceLocale} from "@/lib/workspaceLocale";
import {SupportConsentSettings} from "./SupportConsentSettings";
export { generateAccountMetadata as generateMetadata } from "../accountMetadata";
export const dynamic="force-dynamic";
// The page has no dark shell: the light muted shell text would vanish on a white background.
const pageStyle={padding:"2rem",maxWidth:"48rem",margin:"auto","--fanmind-shell-muted":"var(--foreground)"} as CSSProperties;
export default async function SupportSettings({searchParams}:{searchParams?:Promise<{lang?:string|string[]}>}){
 const i=await supportCustomer();
 const {data}=await getSupabaseServerUser();
 // A switched-off support centre must not send a signed-in user to the login.
 if(!i&&(!data.user||process.env.FANMIND_SUPPORT_CENTRE_ENABLED==="true"))redirect('/login');
 const locale=await resolveWorkspaceLocale({user:data.user,lang:(await searchParams)?.lang});
 const t=(text:string)=>st(locale,text);
 return <main style={pageStyle}><DocumentLanguage language={locale}/><a href="/settings/profile">{t("← Profil & Konto")}</a><h1>{t("Support-KI und Datenschutz")}</h1><p>{t("Hier verwaltest du die freiwillige KI-Beantwortung deiner FanMind-Supportfragen. AGB-Annahme und andere KI-Funktionen werden dadurch nicht geändert.")}</p>{i&&locale==="en"?<p>The settings and the consent text below are currently available in German only.</p>:null}{i?<SupportConsentSettings scope={i.scope}/>:<p>{t("Die Einstellungen zur Support-KI sind derzeit nicht verfügbar. Fragen zum Datenschutz: fanmind@fanmind.ch")}</p>}<a href="/support">{t("Zur Plattformhilfe")}</a></main>;
}
