type Announcement = {
  showPopup: boolean; showBanner: boolean; error: string | null;
  onClosePopup: () => void; onDismissBanner: () => void;
  onOpenCalculator: () => void; retry: () => void;
};
let state: Announcement;
export function setAnnouncementFixture(next: Announcement) { state = next; }
export function useCalculatorAnnouncement() { return state; }
