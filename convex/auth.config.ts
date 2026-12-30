import type { AuthConfig } from "convex/server";
declare const process: { env: { GOOGLE_CLIENT_ID?: string } };
const applicationID = process.env.GOOGLE_CLIENT_ID;
if (!applicationID) throw new Error("Missing GOOGLE_CLIENT_ID");
export default {
  providers: [{ domain: "https://accounts.google.com", applicationID }],
} satisfies AuthConfig;
