import type { CSSProperties, ReactNode } from "react";
import {
  Award, Ban, Bell, Bookmark, Brain, Briefcase, Building2, Calendar, Camera, ChartColumn, CircleCheck, ClipboardList,
  Clock, CreditCard, Eye, Factory, Flag, Flame, Frown, Gem, Gift, Globe, Grape, Heart, Hourglass, Inbox, Key, Lightbulb,
  Link2, Lock, LockOpen, Mail, MapPin, Medal, MessageCircle, Newspaper, Package, Paperclip, Pencil, Pin, Play, Radio,
  Search, Settings, Shield, ShoppingBag, Smartphone, Star, Tag, Target, ThumbsUp, Trash2, TrendingUp, Trophy,
  TriangleAlert, User, Users, Zap, FileText, type LucideIcon,
} from "lucide-react";

/** Emoji used as an interface icon -> drawn icon. Friendly emojis (wine glass, waving hand, clapping) are deliberately absent. */
const ICONS = {
  alert: TriangleAlert, award: Award, ban: Ban, bell: Bell, bookmark: Bookmark, brain: Brain, briefcase: Briefcase,
  building: Building2, calendar: Calendar, camera: Camera, chart: ChartColumn, check: CircleCheck, clipboard: ClipboardList,
  clock: Clock, card: CreditCard, eye: Eye, factory: Factory, file: FileText, flag: Flag, flame: Flame, frown: Frown, gem: Gem,
  gift: Gift, globe: Globe, grape: Grape, heart: Heart, hourglass: Hourglass, inbox: Inbox, key: Key, bulb: Lightbulb,
  link: Link2, lock: Lock, unlock: LockOpen, mail: Mail, pin: MapPin, medal: Medal, message: MessageCircle,
  news: Newspaper, package: Package, clip: Paperclip, pencil: Pencil, pushpin: Pin, play: Play, radio: Radio,
  search: Search, settings: Settings, shield: Shield, bag: ShoppingBag, phone: Smartphone, star: Star, tag: Tag,
  target: Target, like: ThumbsUp, trash: Trash2, trend: TrendingUp, trophy: Trophy, user: User, users: Users, zap: Zap,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

/** Which emoji each icon replaces (used by the one-off codemod and by EmojiText). */
export const EMOJI_TO_ICON: Record<string, IconName> = {
  "⚠️": "alert", "⚠": "alert", "🎖️": "award", "🎖": "award", "🏅": "medal", "🚫": "ban", "🔔": "bell", "🔖": "bookmark",
  "🧠": "brain", "💼": "briefcase", "🏢": "building", "📅": "calendar", "📆": "calendar", "📷": "camera", "📊": "chart",
  "✅": "check", "✔️": "check", "✔": "check", "📋": "clipboard", "🕐": "clock", "💳": "card", "👁️": "eye", "👁": "eye",
  "🏭": "factory", "📄": "file", "📝": "pencil", "🚩": "flag", "🔥": "flame", "😕": "frown", "💎": "gem", "🎁": "gift",
  "🌍": "globe", "🌐": "globe", "🍇": "grape", "❤️": "heart", "❤": "heart", "⏳": "hourglass", "📭": "inbox", "🔑": "key",
  "💡": "bulb", "🔗": "link", "🔒": "lock", "🔐": "lock", "🔓": "unlock", "✉️": "mail", "✉": "mail", "📍": "pin",
  "💬": "message", "📰": "news", "📦": "package", "📎": "clip", "✏️": "pencil", "✏": "pencil", "📌": "pushpin",
  "▶": "play", "▶️": "play", "📡": "radio", "🔍": "search", "⚙️": "settings", "⚙": "settings", "🛡️": "shield", "🛡": "shield",
  "🛍️": "bag", "🛍": "bag", "📱": "phone", "⭐": "star", "🏷️": "tag", "🏷": "tag", "🎯": "target", "👍": "like",
  "🗑️": "trash", "🗑": "trash", "📈": "trend", "🏆": "trophy", "👤": "user", "👥": "users", "⚡": "zap",
};

type IconProps = { name: IconName; size?: number; className?: string; style?: CSSProperties; strokeWidth?: number };

/** Drawn icon that sits in a line of text (decorative: the text next to it carries the meaning). */
export function Icon({ name, size = 16, className, style, strokeWidth = 2 }: IconProps) {
  const Cmp = ICONS[name];
  return <Cmp aria-hidden="true" size={size} strokeWidth={strokeWidth} className={className} style={{ verticalAlign: "-0.17em", flex: "none", ...style }} />;
}

const LEADING = /^(\p{Extended_Pictographic}️?)\s*/u;

/** Renders a string that may start with an emoji (typical of translated labels) with a drawn icon instead. */
export function EmojiText({ text, size = 16 }: { text: string; size?: number }): ReactNode {
  const m = LEADING.exec(text);
  const name = m ? EMOJI_TO_ICON[m[1]] ?? EMOJI_TO_ICON[m[1].replace("️", "")] : undefined;
  if (!m || !name) return text;
  return (<><Icon name={name} size={size} style={{ marginRight: 6 }} />{text.slice(m[0].length)}</>);
}

/** For data that stores an emoji as its "icon": shows the drawn icon when we know the emoji, otherwise renders the value as is. */
export function EmojiIcon({ emoji, size = 16, style }: { emoji: ReactNode; size?: number; style?: CSSProperties }) {
  if (typeof emoji !== "string") return <>{emoji}</>;
  const e = emoji.trim();
  const name = EMOJI_TO_ICON[e] ?? EMOJI_TO_ICON[e.replace("\uFE0F", "")];
  return name ? <Icon name={name} size={size} style={style} /> : <>{emoji}</>;
}
