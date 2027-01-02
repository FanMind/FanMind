export type PublicSupportInput={question:string;history:Array<{role:"user"|"assistant";text:string}>;language:"de"|"en"};
export const PUBLIC_SUPPORT_PRICE_GUIDANCE:string;
export const PUBLIC_SUPPORT_INSTRUCTIONS:string;
export function parsePublicSupportRequest(value:unknown):PublicSupportInput;
export function guardPublicSupportReply(value:unknown,language:"de"|"en"):string;

export function publicSupportPricingReply(language?: "de"|"en"):string;
export function isPublicSupportPricingQuestion(question:string):boolean;

export function publicSupportReplyWorkflow(language?: "de"|"en"):string;

export function publicSupportFacebookGuidance(language?: string): string;

export function publicSupportProviderRequest(input:PublicSupportInput,model:string):{model:string;store:false;max_output_tokens:number;input:Array<{role:"system"|"user";content:string}>};
export function publicSupportProviderText(data:unknown):string;
