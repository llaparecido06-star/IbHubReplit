import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/constants/backendConfig";
import { calculatorNoticePeriod, createCalculatorNoticeApi, createCalculatorNoticeController } from "@workspace/import-tax";

const EMPTY = { showPopup: false, showBanner: false, error: null };
const subscribeEmpty = () => () => {};
const getEmpty = () => EMPTY;
export function useCalculatorAnnouncement() {
  const { user, session, profile } = useAuth();
  const { hasFeature, isLoading } = usePermissions();
  const router = useRouter();
  const period = user && profile && !isLoading ? calculatorNoticePeriod(hasFeature, profile.is_admin === true) : null;
  const id = user?.id;
  const token = session?.access_token;
  const controller = useMemo(() => id && token && period
    ? createCalculatorNoticeController(id, createCalculatorNoticeApi({
      userId: id, token, url: SUPABASE_URL, publicKey: SUPABASE_ANON_KEY,
    })) : null, [id, token, period]);
  const state = useSyncExternalStore(controller?.subscribe ?? subscribeEmpty, controller?.getSnapshot ?? getEmpty, getEmpty);
  useEffect(() => { if (controller) void controller.load(); }, [controller]);
  return {
    ...state,
    onClosePopup: () => controller?.closePopup(),
    onDismissBanner: () => controller?.dismissBanner(),
    retry: () => { if (controller) void controller.load(); },
    onOpenCalculator: () => {
      if (!controller || !period) return;
      controller.closePopup();
      router.push({ pathname: "/(tabs)/network", params: { ferramenta: "import-calculator", periodo: period, abrir: String(Date.now()) } });
    },
  };
}
