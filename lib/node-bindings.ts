import "server-only";

// Direct Node requests have no trusted identity gateway. Never grant owner
// access based on a visitor-supplied oai-authenticated-user-* header.
export const env = {
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  PAYMOB_PUBLIC_KEY: process.env.PAYMOB_PUBLIC_KEY,
  PAYMOB_SECRET_KEY: process.env.PAYMOB_SECRET_KEY,
  PAYMOB_HMAC_SECRET: process.env.PAYMOB_HMAC_SECRET,
  PAYMOB_INTEGRATION_ID: process.env.PAYMOB_INTEGRATION_ID,
  STORE_PUBLIC_URL: process.env.STORE_PUBLIC_URL,
  STORE_ADMIN_USER_ID: process.env.STORE_ADMIN_USER_ID,
  STORE_TRUSTED_GATEWAY: undefined,
  STORE_OWNER_EMAIL: undefined,
  BUCKET: undefined
};
