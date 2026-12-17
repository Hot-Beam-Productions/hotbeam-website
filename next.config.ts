import type { NextConfig } from "next";

const R2_HOSTNAME = process.env.NEXT_PUBLIC_R2_DOMAIN || "pub-ec3449af645a4c318ca0a84f96ef82c8.r2.dev";
const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID;
const CONTACT_ENDPOINT = process.env.NEXT_PUBLIC_CONTACT_ENDPOINT ?? process.env.NEXT_PUBLIC_WORKER_URL;
const NEXT_PUBLIC_FIREBASE_API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? process.env.FIREBASE_API_KEY;
const NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? process.env.FIREBASE_AUTH_DOMAIN;
const NEXT_PUBLIC_FIREBASE_PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? process.env.FIREBASE_PROJECT_ID;
const NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? process.env.FIREBASE_STORAGE_BUCKET;
const NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID =
  process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? process.env.FIREBASE_MESSAGING_SENDER_ID;
const NEXT_PUBLIC_FIREBASE_APP_ID = process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? process.env.FIREBASE_APP_ID;

function getContactOrigin(endpoint: string | undefined): string | null {
  if (!endpoint) return null;
  try {
    return new URL(endpoint).origin;
  } catch {
    return null;
  }
}

const contactOrigin = getContactOrigin(CONTACT_ENDPOINT);
const r2ImageSource = R2_HOSTNAME ? `https://${R2_HOSTNAME}` : "";
const r2UploadSource = R2_ACCOUNT_ID ? `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : "";
const mediaOrigin = process.env.HB_MEDIA_ORIGIN ? new URL(process.env.HB_MEDIA_ORIGIN).origin : "";
const connectSrc = [
  "'self'",
  "https://challenges.cloudflare.com",
  "https://graph.instagram.com",
  "https://firestore.googleapis.com",
  "https://identitytoolkit.googleapis.com",
  "https://securetoken.googleapis.com",
  "https://www.googleapis.com",
  "https://*.r2.cloudflarestorage.com",
  ...(r2ImageSource ? [r2ImageSource] : []),
  ...(r2UploadSource ? [r2UploadSource] : []),
  ...(mediaOrigin ? [mediaOrigin] : []),
  ...(contactOrigin ? [contactOrigin] : []),
].join(" ");
const imageSources = [
  "'self'",
  "data:",
  "blob:",
  "https://*.r2.cloudflarestorage.com",
  "https://*.cdninstagram.com",
  "https://*.instagram.com",
  ...(mediaOrigin ? [mediaOrigin] : []),
  ...(r2ImageSource ? [r2ImageSource] : []),
].join(" ");

const ContentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' " + (process.env.NODE_ENV === "development" ? "'unsafe-eval' " : "") + "https://challenges.cloudflare.com https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  `img-src ${imageSources}`,
  `media-src 'self' blob: https://*.r2.cloudflarestorage.com ${r2ImageSource} ${mediaOrigin}`.trim(),
  `connect-src ${connectSrc}`,
  "frame-src 'self' https://challenges.cloudflare.com https://accounts.google.com https://*.firebaseapp.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["@google-cloud/firestore", "google-auth-library", "@vercel/oidc"],
  outputFileTracingExcludes: { "/*": ["./.hotbeam/**/*", "./tests/**/*", "./.env*"] },
  env: {
    NEXT_PUBLIC_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    NEXT_PUBLIC_FIREBASE_APP_ID,
  },
  images: {
    remotePatterns: [
      ...(R2_HOSTNAME
        ? [
            {
              protocol: "https" as const,
              hostname: R2_HOSTNAME,
            },
          ]
        : []),
      {
        protocol: "https",
        hostname: "*.cdninstagram.com",
      },
      {
        protocol: "https",
        hostname: "*.instagram.com",
      },
      {
        protocol: "https",
        hostname: "picsum.photos",
      },
    ],
  },
  async headers() {
    return [
      ...["10w-rgb-projector-reference.webp", "led-panel-500.webp", "f34-2m-reference.jpg"].map((file) => ({
        source: "/equipment/" + file,
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      })),
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: ContentSecurityPolicy },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/work/bunt-shrine-la-lasers",
        destination: "/work",
        permanent: true,
      },
      {
        source: "/rentals/lightspace-unicorn-40w-fb4",
        destination: "/rentals/unity-elite-pro-40-fb4",
        permanent: true,
      },
      {
        source: "/admin/rentals/lightspace-unicorn-40w-fb4",
        destination: "/admin/rentals/unity-elite-pro-40-fb4",
        permanent: true,
      },
      {
        source: "/rentals/1-5m-f34-aluminum-square-truss",
        destination: "/rentals/2m-f34-aluminum-square-truss",
        permanent: true,
      },
      {
        source: "/admin/rentals/1-5m-f34-aluminum-square-truss",
        destination: "/admin/rentals/2m-f34-aluminum-square-truss",
        permanent: true,
      },
      {
        source: "/rentals/premium-led-video-wall-system-2-8mm-vx400",
        destination: "/rentals/led-video-wall-panel-500mm-2-9mm",
        permanent: true,
      },
      {
        source: "/admin/rentals/premium-led-video-wall-system-2-8mm-vx400",
        destination: "/admin/rentals/led-video-wall-panel-500mm-2-9mm",
        permanent: true,
      },
      {
        source: "/sitemap",
        destination: "/sitemap.xml",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
