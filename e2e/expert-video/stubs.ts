export async function listGeneratedContent() {
  return { ok: true as const, items: [], live: true };
}
export async function getMyCredits() {
  return { ok: true as const, credits: { balance: 240, allowance: 2500, periodEnd: "2026-12-31" } };
}
export async function generateExpertScriptFn() {
  return { ok: true as const, script: "Сегодня коротко про первую консультацию." };
}
export async function createExpertVideoFn() {
  return { ok: true as const, id: "preview" };
}
export async function listExpertPortraitsFn() {
  return { ok: true as const, items: [] };
}
export async function uploadChatAttachment() {
  return { path: "preview/photo.jpg", url: null };
}
export function storageRef(path: string) {
  return "storage://chat-attachments/" + path;
}
export const supabase = {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: "preview" } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  storage: {
    from: () => ({
      createSignedUrl: async () => ({ data: { signedUrl: null } }),
    }),
  },
};
