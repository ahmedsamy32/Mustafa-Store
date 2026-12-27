declare namespace Cloudflare {
  interface Env {
    SUPABASE_URL?: string;
    SUPABASE_SECRET_KEY?: string;
    BUCKET: R2Bucket;
    STORE_ADMIN_USER_ID?: string;
    STORE_TRUSTED_GATEWAY?: string;
    STORE_OWNER_EMAIL?: string;
    PAYMOB_PUBLIC_KEY?: string;
    PAYMOB_SECRET_KEY?: string;
    PAYMOB_HMAC_SECRET?: string;
    PAYMOB_INTEGRATION_ID?: string;
    STORE_PUBLIC_URL?: string;
  }
}
