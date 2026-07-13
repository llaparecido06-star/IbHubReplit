import { useWindowDimensions } from "react-native";

export const TABLET_BREAKPOINT = 768;
export const CONTENT_MAX_WIDTH = 680;
export const MODAL_MAX_WIDTH = 520;

export function useTabletLayout() {
  const { width } = useWindowDimensions();
  const isTablet = width >= TABLET_BREAKPOINT;
  const contentMaxWidth = Math.min(width, CONTENT_MAX_WIDTH);
  const numColumns = isTablet ? 3 : 2;
  return { isTablet, contentMaxWidth, numColumns, screenWidth: width };
}
