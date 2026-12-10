/**
 * D1 database ids. `cf d1 ...` commands address databases by UUID only.
 * - LOCAL_D1_ID: fixed id of the local (dev/test) database, used in every mode except production.
 * - PRODUCTION_D1_ID: the real Cloudflare database (created once with `cf d1 create`).
 */
export const LOCAL_D1_ID = "00000000-0000-4000-8000-00000000d1d1";
export const PRODUCTION_D1_ID = "c24e39d8-ed1f-449a-a40c-dbefdb2e18dd";
