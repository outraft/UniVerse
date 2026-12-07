/**
 * Sends confirmation codes. The interface keeps the provider swappable and lets
 * tests capture codes. Without RESEND_API_KEY codes are printed to the console.
 */
import type { Env } from "../env";

export interface Mailer {
  sendCode(to: string, code: string): Promise<void>;
}

export function createMailer(env: Env): Mailer {
  if (!env.RESEND_API_KEY) {
    return {
      async sendCode(to, code) {
        console.log(`[dev mail] confirmation code for ${to}: ${code}`);
      },
    };
  }
  return {
    async sendCode(to, code) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: env.MAIL_FROM,
          to,
          subject: "Your UniVerse confirmation code",
          text: `Your UniVerse confirmation code is ${code}. It expires in 15 minutes.`,
        }),
      });
      if (!res.ok) throw new Error(`Mail provider answered ${res.status}`);
    },
  };
}
