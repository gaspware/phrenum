/** The services an app can be given, shared by the browser and the server. */
import { msg } from "@/lib/i18n";

export type Field = {
  /** The environment variable the app reads. */
  name: string;
  /** A secret is never shown again, and agents do not get it. */
  secret?: boolean;
  optional?: boolean;
  /** Left empty, a random value is made. */
  generate?: boolean;
};

export type Provider = {
  id: string;
  name: string;
  /** Where to get the keys. */
  url?: string;
  /** Hosts the running app has to reach. */
  hosts?: string[];
  fields: Field[];
  /** For the agent that writes the code, so in English. */
  task: string;
};

export const ADDONS: { id: string; label: string; about: string; providers: Provider[] }[] = [
  {
    id: "signin", label: msg("Sign-in"), about: msg("Let people create accounts and sign in."),
    providers: [
      {
        id: "email", name: "Email and password", fields: [{ name: "AUTH_SECRET", secret: true, generate: true }],
        task: "Add sign-up, sign-in and sign-out with email and password, using a well-known library for this stack. Hash passwords, keep sessions in secure cookies signed with AUTH_SECRET, and limit repeated attempts.",
      },
      {
        id: "google", name: "Google", url: "https://console.cloud.google.com/apis/credentials",
        hosts: ["accounts.google.com", "oauth2.googleapis.com", "www.googleapis.com"],
        fields: [{ name: "GOOGLE_CLIENT_ID" }, { name: "GOOGLE_CLIENT_SECRET", secret: true }, { name: "AUTH_SECRET", secret: true, generate: true }],
        task: "Add sign-in with Google (OpenID Connect), using a well-known library for this stack. Check state and the ID token, and keep sessions in secure cookies signed with AUTH_SECRET.",
      },
      {
        id: "clerk", name: "Clerk", url: "https://dashboard.clerk.com", hosts: ["api.clerk.com"],
        fields: [{ name: "CLERK_PUBLISHABLE_KEY" }, { name: "CLERK_SECRET_KEY", secret: true }],
        task: "Add sign-up, sign-in and sign-out with Clerk's official SDK for this stack, and protect the pages that need a user.",
      },
    ],
  },
  {
    id: "payments", label: msg("Payments"), about: msg("Take one-off payments or subscriptions."),
    providers: [
      {
        id: "stripe", name: "Stripe", url: "https://dashboard.stripe.com/apikeys", hosts: ["api.stripe.com"],
        fields: [{ name: "STRIPE_PUBLISHABLE_KEY" }, { name: "STRIPE_SECRET_KEY", secret: true }, { name: "STRIPE_WEBHOOK_SECRET", secret: true, optional: true }],
        task: "Add payments with Stripe Checkout and the official SDK. Set prices on the server, and treat an order as paid only from a webhook whose signature is checked with STRIPE_WEBHOOK_SECRET.",
      },
      {
        id: "vipps", name: "Vipps MobilePay", url: "https://portal.vippsmobilepay.com", hosts: ["api.vipps.no", "apitest.vipps.no"],
        fields: [
          { name: "VIPPS_CLIENT_ID" }, { name: "VIPPS_CLIENT_SECRET", secret: true }, { name: "VIPPS_SUBSCRIPTION_KEY", secret: true },
          { name: "VIPPS_MERCHANT_SERIAL_NUMBER" }, { name: "VIPPS_API_URL", optional: true },
        ],
        task: "Add payments with the Vipps MobilePay ePayment API. Use VIPPS_API_URL as the base address, defaulting to the test server https://apitest.vipps.no, and confirm a payment's state on the server before treating it as paid.",
      },
      {
        id: "lemonsqueezy", name: "Lemon Squeezy", url: "https://app.lemonsqueezy.com/settings/api", hosts: ["api.lemonsqueezy.com"],
        fields: [{ name: "LEMONSQUEEZY_API_KEY", secret: true }, { name: "LEMONSQUEEZY_STORE_ID" }, { name: "LEMONSQUEEZY_WEBHOOK_SECRET", secret: true, optional: true }],
        task: "Add payments with Lemon Squeezy checkouts, and treat an order as paid only from a webhook whose signature is checked with LEMONSQUEEZY_WEBHOOK_SECRET.",
      },
    ],
  },
  {
    id: "email", label: msg("Email"), about: msg("Send receipts, links and notices."),
    providers: [
      {
        id: "resend", name: "Resend", url: "https://resend.com/api-keys", hosts: ["api.resend.com"],
        fields: [{ name: "RESEND_API_KEY", secret: true }, { name: "EMAIL_FROM" }],
        task: "Add email sending with Resend, from the address in EMAIL_FROM, behind one small function the rest of the app calls.",
      },
      {
        id: "smtp", name: "SMTP",
        fields: [{ name: "SMTP_HOST" }, { name: "SMTP_PORT" }, { name: "SMTP_USER" }, { name: "SMTP_PASSWORD", secret: true }, { name: "EMAIL_FROM" }],
        task: "Add email sending over SMTP with TLS, from the address in EMAIL_FROM, behind one small function the rest of the app calls.",
      },
    ],
  },
  {
    id: "storage", label: msg("File storage"), about: msg("Keep uploads and other files."),
    providers: [
      {
        id: "s3", name: "S3-compatible (AWS, Cloudflare R2, MinIO)",
        fields: [
          { name: "S3_ENDPOINT", optional: true }, { name: "S3_REGION" }, { name: "S3_BUCKET" },
          { name: "S3_ACCESS_KEY_ID", secret: true }, { name: "S3_SECRET_ACCESS_KEY", secret: true },
        ],
        task: "Add file uploads kept in S3-compatible storage with the official AWS SDK. Use S3_ENDPOINT when it is set. Keep the bucket private, give out short-lived signed links, and limit file size and type.",
      },
    ],
  },
  {
    id: "analytics", label: msg("Analytics"), about: msg("See how the app is used."),
    providers: [
      {
        id: "plausible", name: "Plausible", url: "https://plausible.io/sites",
        fields: [{ name: "PLAUSIBLE_DOMAIN" }, { name: "PLAUSIBLE_SRC", optional: true }],
        task: "Add Plausible analytics for the site named in PLAUSIBLE_DOMAIN, loading the script from PLAUSIBLE_SRC when it is set. Load nothing when the domain is not set.",
      },
      {
        id: "umami", name: "Umami", url: "https://umami.is/docs/add-a-website",
        fields: [{ name: "UMAMI_WEBSITE_ID" }, { name: "UMAMI_SRC" }],
        task: "Add Umami analytics with the website ID in UMAMI_WEBSITE_ID and the script from UMAMI_SRC. Load nothing when they are not set.",
      },
      {
        id: "google-analytics", name: "Google Analytics", url: "https://analytics.google.com",
        fields: [{ name: "GA_MEASUREMENT_ID" }],
        task: "Add Google Analytics 4 with the ID in GA_MEASUREMENT_ID, loaded only after the visitor agrees to it. Load nothing when the ID is not set.",
      },
    ],
  },
];

export const findProvider = (id: string) => ADDONS.flatMap((a) => a.providers).find((p) => p.id === id);

/** What to ask the agent for. It names the variables and holds no values. */
export function addonTask(provider: Provider) {
  const names = provider.fields.map((f) => f.name).join(", ");
  return `${provider.task}

Read the settings from these environment variables: ${names}. List them without values in .env.example. Never write, print or ask for their values. The secret ones are not in your environment on purpose, so make the app start and say what is missing when they are not set, and test without them.`;
}
