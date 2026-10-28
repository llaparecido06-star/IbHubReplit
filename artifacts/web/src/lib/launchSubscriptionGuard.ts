interface LaunchProfile {
  stripe_subscription_id?: string | null;
  stripe_subscription_status?: string | null;
  annual_plan_expires_at?: string | null;
}

// Access (including courtesy) is not the same as an existing paid subscription.
// The server remains authoritative and checks the provider before checkout.
export function hasExistingLaunchSubscription(profile: LaunchProfile | null, now = Date.now()): boolean {
  if (!profile) return false;
  const openStatuses = ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"];
  if (openStatuses.includes(profile.stripe_subscription_status ?? "")) return true;
  if (profile.stripe_subscription_id && !profile.stripe_subscription_status) return true;
  return !!profile.annual_plan_expires_at && Date.parse(profile.annual_plan_expires_at) > now;
}
