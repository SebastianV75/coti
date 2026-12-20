import { expect } from "@playwright/test";
import { MAIL_URL } from "./env";

/** Access code from the last email that address received. */
export async function codeFor(email: string): Promise<string> {
  let code = "";
  await expect(async () => {
    const last = (await (await fetch(`${MAIL_URL}/last?to=${encodeURIComponent(email)}`)).json()) as { subject: string } | null;
    code = /\d{6}/.exec(last?.subject ?? "")?.[0] ?? "";
    expect(code, `access code for ${email}`).toMatch(/^\d{6}$/);
  }).toPass({ timeout: 10_000 });
  return code;
}
