export function isChatAdminStorageObjectAbsent(response:Response):Promise<boolean>;
export function waitForChatAdminStorageObjectAbsent(
 probe:(signal:AbortSignal)=>Promise<Response>,
 options?:{budgetMs?:number;now?:()=>number;sleep?:(ms:number)=>Promise<void>;observe?:(classification:'absent'|'late_absence'|'cached_present'|'uncached_present'|'unverified_response'|'probe_error')=>void},
):Promise<boolean>;
