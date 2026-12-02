import Link from "next/link";
import { notFound } from "next/navigation";
import { hasChatAdminFanSchema, hasChatAdminStructuredOffersSchema, requireChatAdminCapability, listChatCharacters } from "@/lib/chatAdmin";
import { ChatAdminClient } from "./ChatAdminClient";
import { mediaEnabled } from "@/lib/chatAdminMedia";
import styles from "./chatadmin.module.css";
export const dynamic="force-dynamic";
export default async function ChatAdminPage(){
  let characters,fansEnabled=false,structuredOffersEnabled=false;
  try{const {workspace}=await requireChatAdminCapability();[characters,fansEnabled,structuredOffersEnabled]=await Promise.all([listChatCharacters(workspace.id),hasChatAdminFanSchema(workspace.id),hasChatAdminStructuredOffersSchema(workspace.id)]);}catch{notFound()}
  return (
    <main className={styles.page}>
      <header>
        <a href="/dashboard">← Dashboard</a>
        <div>
          <h1>Creator CRM</h1>
          <p>Models · Fans · Gespräche</p>
          {!fansEnabled && <p>Die Fan-Erweiterung ist noch nicht aktiviert. Es werden keine Fan-Daten abgefragt oder geschrieben; der bestehende Character-Flow bleibt verfügbar.</p>}
        </div>
        <nav className={styles.channelLinks} aria-label="FanMind-Kanaleingänge">
          <Link href="/inbox?channel=facebook" prefetch={false}>Facebook-Inbox</Link>
          <Link href="/inbox?channel=instagram" prefetch={false}>Instagram-Inbox</Link>
        </nav>
      </header>
      <ChatAdminClient
        initialCharacters={characters}
        fanRuntimeEnabled={fansEnabled}
        structuredOffersEnabled={structuredOffersEnabled}
        mediaLibraryEnabled={mediaEnabled()}
      />
    </main>
  );
}
