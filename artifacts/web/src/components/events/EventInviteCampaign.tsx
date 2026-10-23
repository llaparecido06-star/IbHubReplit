import { useLocation } from "wouter";
import { EventInviteDialog } from "./EventInviteDialog";
import { useEventInvite } from "@/lib/eventInvite/useEventInvite";
import { CAMPAIGN_AUDIENCE_ID, canPresentEventInvite } from "@/lib/eventInvite/core";

/** Global campaign: never gated by a particular page, profile, plan or feed request. */
export function EventInviteCampaign() {
  const [location] = useLocation();
  const invite = useEventInvite({
    userId: CAMPAIGN_AUDIENCE_ID,
    ready: canPresentEventInvite(location),
  });
  return <EventInviteDialog open={invite.visible} onDismiss={invite.dismiss} />;
}
