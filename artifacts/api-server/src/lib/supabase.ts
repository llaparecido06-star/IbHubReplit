import { createClient as createSupabaseJsClient, type SupabaseClient, type SupabaseClientOptions } from "@supabase/supabase-js";

/** Server-side budgets for Supabase requests. */
export const SUPABASE_TIMEOUTS = {
  fast: 5_000,
  read: 15_000,
  default: 15_000,
  write: 30_000,
  background: 120_000,
  upload: 90 * 60 * 1_000,
} as const;
export const SUPABASE_TIMEOUT_BUDGETS = SUPABASE_TIMEOUTS;

export type SupabaseTimeoutBudget = keyof typeof SUPABASE_TIMEOUTS;

export class SupabaseTimeoutError extends Error {
  readonly code = "SUPABASE_REQUEST_TIMEOUT";
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`Supabase request timed out after ${timeoutMs}ms`);
    this.name = "SupabaseTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

export function isSupabaseTimeoutError(error: unknown): error is SupabaseTimeoutError {
  return error instanceof SupabaseTimeoutError
    || (error instanceof Error && (error.name === "SupabaseTimeoutError" || error.name === "TimeoutError"));
}

/**
 * Adds a deadline to fetch without mutating either the caller's signal or any
 * process-global fetch/auth state. A caller cancellation remains distinguishable
 * from a deadline cancellation.
 */
export function createTimeoutFetch(timeoutMs: number, baseFetch: typeof fetch = fetch): typeof fetch {
  return async (input, init = {}) => {
    const controller = new AbortController();
    const callerSignal = init.signal;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const abortFromCaller = () => controller.abort(callerSignal?.reason);
    if (callerSignal) {
      if (callerSignal.aborted) abortFromCaller();
      else callerSignal.addEventListener("abort", abortFromCaller, { once: true });
    }
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new SupabaseTimeoutError(timeoutMs));
    }, timeoutMs);
    try {
      return await baseFetch(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new SupabaseTimeoutError(timeoutMs);
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
      callerSignal?.removeEventListener("abort", abortFromCaller);
    }
  };
}

/**
 * The only server-side Supabase client factory. Options are passed through
 * unchanged except for composing the timeout-aware fetch into global.fetch.
 */
export function createSupabaseClient(
  url: string,
  key: string,
  options: SupabaseClientOptions<any> = {},
  budget: SupabaseTimeoutBudget = "default",
): SupabaseClient<any> {
  const callerFetch = options.global?.fetch ?? fetch;
  return createSupabaseJsClient<any>(url, key, {
    ...options,
    global: {
      ...options.global,
      fetch: createTimeoutFetch(SUPABASE_TIMEOUTS[budget], callerFetch),
    },
  });
}