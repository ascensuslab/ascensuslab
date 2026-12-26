// the app's modules read process.env (lib/brand.ts: the storage host the AI model lives on); a browser has no `process`
export const process = {
  env: {
    NODE_ENV: "production",
    CLOUDFLARE_R2_PUBLIC_URL: "https://storage.ascensuslab.com",
    NEXT_PUBLIC_BRAND_NAME: "Ascensus Lab",
    NEXT_PUBLIC_BRAND_SLUG: "ascensuslab",
    NEXT_PUBLIC_APP_URL: "https://www.ascensuslab.com",
    NEXT_PUBLIC_STORAGE_URL: "https://storage.ascensuslab.com",
  },
};
