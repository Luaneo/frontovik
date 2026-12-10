/**
 * Fixed id of the local (dev/test) D1 database. `cf d1 ... --local` addresses databases by UUID,
 * so the binding gets this id in every mode except production (see cloudflare.config.ts).
 */
export const LOCAL_D1_ID = "00000000-0000-4000-8000-00000000d1d1";
