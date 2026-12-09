import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import { supabase } from "@/lib/supabase";
import { useLocation } from "wouter";
import {
  Heart, MessageCircle, CornerDownRight, UserPlus, Users,
  AtSign, UserCheck, BarChart2, Bell as BellIcon,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCorporateAccessSync } from "@/hooks/useCorporateAccess";
import { useGuestStatusSync } from "@/hooks/useIndividualGuest";
import { useCompanyWallets } from "@/hooks/useCompanyWallets";
import { usePermissions } from "@/context/PermissionsContext";
import { useMarketFeedBadge } from "@/context/MarketFeedBadgeContext";
import {
  fetchProfileStats,
  fetchWebCompanyPages,
  fetchConnectionsList,
  fetchFollowersList,
  fetchFollowingList,
  WebCompanyPage,
  ProfilePerson,
  createWebPost,
  uploadWebPostImage,
  uploadWebPostVideo,
  uploadWebPostPdf,
  addWineEntry,
  fetchWebNotifications,
  markWebNotificationRead,
  markAllWebNotificationsRead,
  WebNotification,
  Poll,
  sendMentionNotifications,
  fetchWebConversations,
  WebConversation,
} from "@/services/api";
import { MiniChatPanel } from "@/components/chat/MiniChatPanel";
import { MentionTextArea } from "@/components/MentionTextArea";
import { Icon } from "@/components/ui/Icon";
import { EmojiIcon } from "@/components/ui/Icon";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const BG     = "#f5f5f0";
const WHITE  = "#ffffff";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";

const LANGUAGES = [
  { code: "pt", flag: "🇧🇷", label: "PT" },
  { code: "en", flag: "🇺🇸", label: "EN" },
  { code: "es", flag: "🇪🇸", label: "ES" },
  { code: "it", flag: "🇮🇹", label: "IT" },
  { code: "fr", flag: "🇫🇷", label: "FR" },
] as const;

/* ─── Icons ──────────────────────────────── */
const I = {
  home:      <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,
  market:    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>,
  article:   <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8"/><path d="M15 18h-5"/><path d="M10 6h8v4h-8V6z"/></svg>,
  brief:     <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>,
  msg:       <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  group:     <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  wine:      <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M8 22H5a2 2 0 0 1-2-2V6l3-3h14a2 2 0 0 1 2 2v5"/><circle cx="16" cy="16" r="6"/></svg>,
  save:      <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>,
  settings:  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  calendar:  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  award:     <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/></svg>,
  block:     <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>,
  gift:      <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>,
  trending:  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>,
  bell:      <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>,
  search:    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  chevDown:  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>,
  image:     <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>,
  video:     <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>,
  poll:      <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>,
  star:      <svg width="18" height="18" fill="currentColor" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>,
  x:         <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>,
  company:   <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/><path d="M9 9v.01"/><path d="M9 12v.01"/><path d="M9 15v.01"/><path d="M9 18v.01"/></svg>,
  chevRight: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>,
  ia:        <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4M22 5h-4M4 17v2M5 18H3"/></svg>,
};

/* ─── Notification helpers ───────────────────────────────────────────── */

function useWindowWidth() {
  const [width, setWidth] = useState(typeof window !== "undefined" ? window.innerWidth : 1280);
  useEffect(() => {
    const h = () => setWidth(window.innerWidth);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return width;
}

function isActive(current: string, path: string) {
  if (path === "/app") return current === "/app" || current === "/app/";
  return current === path || current.startsWith(path + "/");
}

function Avatar({ src, name, size = 36, bg = "#722f37" }: { src?: string | null; name: string; size?: number; bg?: string }) {
  const [imgError, setImgError] = React.useState(false);
  const fallback = (
    <div style={{
      width: size, height: size, borderRadius: "50%", backgroundColor: bg,
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.38, fontWeight: 800, color: WHITE, flexShrink: 0,
    }}>
      {(name?.[0] ?? "U").toUpperCase()}
    </div>
  );
  if (src && !imgError) {
    return <img src={src} alt={name} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} onError={() => setImgError(true)} />;
  }
  return fallback;
}

/* ─── CreatePost Modal ───────────────────── */
type PostTab = "texto" | "foto" | "video" | "pdf" | "enquete" | "vinho";

interface CreatePostModalProps {
  profile: { id: string; full_name?: string | null; avatar_url?: string | null; username?: string | null; plan?: string | null };
  userId: string;
  companyPageId?: string | null;
  companyName?: string | null;
  companyAvatar?: string | null;
  onClose: () => void;
  onCreated: () => void;
}

function CreatePostModal({ profile, userId, companyPageId, companyName, companyAvatar, onClose, onCreated }: CreatePostModalProps) {
  const { t } = useTranslation();
  const isMobile = useWindowWidth() < 768;
  const [tab, setTab]           = useState<PostTab>("texto");
  const [content, setContent]   = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Foto (shared between foto tab and vinho tab)
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  // Wine photo (separate picker for vinho tab)
  const [wineImageFile, setWineImageFile] = useState<File | null>(null);
  const [wineImagePreview, setWineImagePreview] = useState<string | null>(null);

  // Vídeo
  const [videoFile, setVideoFile]       = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState<string | null>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  // PDF
  const [pdfFile, setPdfFile]   = useState<File | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const handlePdfChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf") {
      alert(t("error_invalid_pdf"));
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      alert(t("error_pdf_size"));
      return;
    }
    setPdfFile(file);
  };

  const isPaidPlan       = profile.plan != null && profile.plan !== "gratuito";
  const MAX_VIDEO_SEC    = isPaidPlan ? 3600 : 300;
  const MAX_VIDEO_BYTES  = isPaidPlan ? 2 * 1024 * 1024 * 1024 : 500 * 1024 * 1024;
  const VIDEO_DUR_LABEL  = isPaidPlan ? "1 hora" : "5 minutos";
  const VIDEO_SIZE_LABEL = isPaidPlan ? "2 GB" : "500 MB";

  const handleVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      alert(t("error_invalid_video"));
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      alert(t("error_video_size", { size: VIDEO_SIZE_LABEL }));
      return;
    }
    const vid = document.createElement("video");
    vid.preload = "metadata";
    vid.onloadedmetadata = () => {
      URL.revokeObjectURL(vid.src);
      if (vid.duration > MAX_VIDEO_SEC) {
        alert(t("error_video_duration", { duration: VIDEO_DUR_LABEL }));
        return;
      }
      setVideoFile(file);
      setVideoPreview(URL.createObjectURL(file));
    };
    vid.src = URL.createObjectURL(file);
  };

  // Enquete
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const POLL_DURATION_OPTIONS = [
    { days: 1,  label: t("poll_duration_1d") },
    { days: 3,  label: t("poll_duration_3d") },
    { days: 7,  label: t("poll_duration_7d") },
    { days: 14, label: t("poll_duration_2w") },
  ];
  const [pollDurationDays, setPollDurationDays] = useState(3);
  const [pollDurationOpen, setPollDurationOpen] = useState(false);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);

  // Avaliação de Vinho
  const [wineName, setWineName]       = useState("");
  const [wineGrape, setWineGrape]     = useState("");
  const [wineSafra, setWineSafra]     = useState("");
  const [wineEan, setWineEan]         = useState("");
  const [wineProducer, setWineProducer] = useState("");
  const [wineCountry, setWineCountry] = useState("");
  const [wineRegion, setWineRegion]   = useState("");
  const [wineScore, setWineScore]     = useState(85);
  const [wineNotes, setWineNotes]     = useState("");

  const name = companyPageId ? (companyName ?? t("shell_company_fallback")) : (profile.full_name ?? t("shell_user_fallback"));
  const avatarSrc = companyPageId ? companyAvatar : profile.avatar_url;

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => setImagePreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleWineImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setWineImageFile(file);
    const reader = new FileReader();
    reader.onload = () => setWineImagePreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const buildContent = (): string => {
    if (tab === "texto") return content;
    if (tab === "foto")  return content;
    if (tab === "video") return content;
    if (tab === "pdf")   return content;
    if (tab === "enquete") return content;

    if (tab === "vinho") {
      const stars = Math.max(1, Math.min(5, Math.round(wineScore / 20)));
      const starsStr = "⭐".repeat(stars);
      const metaLine = [
        wineGrape.trim()    ? `🍇 ${wineGrape.trim()}`    : "",
        wineSafra.trim()    ? `📅 ${wineSafra.trim()}`     : "",
        wineProducer.trim() ? `🏭 ${wineProducer.trim()}`  : "",
        wineRegion.trim()   ? `📍 ${wineRegion.trim()}`    : "",
        wineCountry.trim()  ? `🌍 ${wineCountry.trim()}`   : "",
      ].filter(Boolean).join(" · ");
      return [
        `${starsStr} ${wineName || t("shell_wine_fallback")}`,
        metaLine,
        `📊 ${t("shell_wine_score_label")}: ${wineScore}/100`,
        wineEan.trim()   ? `🏷️ EAN: ${wineEan.trim()}`   : "",
        wineNotes.trim() ? `📝 ${wineNotes.trim()}`        : "",
      ].filter(Boolean).join("\n");
    }
    return content;
  };

  const canSubmit = () => {
    if (tab === "texto") return content.trim().length > 0;
    if (tab === "foto")  return imagePreview !== null;
    if (tab === "video") return videoFile !== null;
    if (tab === "pdf")   return pdfFile !== null;
    if (tab === "enquete") return pollOptions.filter(o => o.trim()).length >= 2;
    if (tab === "vinho") return wineName.trim().length > 0;
    return false;
  };

  const handleSubmit = async () => {
    if (!canSubmit() || submitting) return;
    setSubmitting(true);
    let image_url: string | null = null;
    let video_url: string | null = null;
    if (tab === "foto" && imageFile) {
      image_url = await uploadWebPostImage(imageFile, userId);
      if (!image_url) {
        setSubmitting(false);
        alert(t("error_image_upload"));
        return;
      }
    }
    if (tab === "vinho" && wineImageFile) {
      image_url = await uploadWebPostImage(wineImageFile, userId);
      if (!image_url) {
        setSubmitting(false);
        alert(t("error_wine_photo_upload"));
        return;
      }
    }
    if (tab === "video" && videoFile) {
      video_url = await uploadWebPostVideo(videoFile, userId);
      if (!video_url) {
        setSubmitting(false);
        alert(t("error_video_upload"));
        return;
      }
    }
    let pdf_url: string | null = null;
    let pdf_name: string | null = null;
    if (tab === "pdf" && pdfFile) {
      const result = await uploadWebPostPdf(pdfFile, userId);
      if (!result) {
        setSubmitting(false);
        alert(t("error_pdf_upload"));
        return;
      }
      pdf_url = result.url;
      pdf_name = result.name;
    }
    let poll: Poll | null = null;
    if (tab === "enquete") {
      const opts = pollOptions.filter(o => o.trim());
      const days = pollDurationDays;
      const expiresAt = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
      poll = { options: opts.map(opt => ({ text: opt, votes: 0 })), total_votes: 0, closed: false, expires_at: expiresAt, allow_multiple: pollAllowMultiple };
    }
    const finalContent = buildContent();
    let newPost: Awaited<ReturnType<typeof createWebPost>> = null;
    try {
      newPost = await createWebPost({
        user_id: userId,
        content: finalContent,
        image_url: image_url ?? null,
        video_url: video_url ?? null,
        pdf_url: pdf_url ?? null,
        pdf_name: pdf_name ?? null,
        company_page_id: companyPageId ?? null,
        poll,
      });
    } catch (err) {
      setSubmitting(false);
      alert(err instanceof Error ? err.message : t("error_publish"));
      return;
    }
    if (!newPost) {
      setSubmitting(false);
      alert(t("error_publish"));
      return;
    }
    if (finalContent.includes("@") && userId) {
      const actorName = companyPageId ? (companyName ?? t("shell_company_fallback")) : (profile.full_name ?? t("shell_user_fallback"));
      sendMentionNotifications(finalContent, userId, actorName, (newPost as any)?.id);
    }
    if (tab === "vinho" && wineName.trim()) {
      addWineEntry({
        user_id: userId,
        name: wineName.trim(),
        vintage: wineSafra.trim() || null,
        ean: wineEan.trim() || null,
        grape: wineGrape.trim() || null,
        region: wineRegion.trim() || null,
        producer: wineProducer.trim() || null,
        country: wineCountry.trim() || null,
        rating: Math.max(1, Math.min(5, Math.round(wineScore / 20))),
        score_100: wineScore,
        notes: wineNotes.trim() || null,
        qty: 1,
        status: "consumido",
        is_private: false,
      }).catch(() => {});
    }
    setSubmitting(false);
    onCreated();
    onClose();
  };

  const TABS: { key: PostTab; label: string; icon: React.ReactNode }[] = [
    { key: "texto",   label: t("tab_post"),  icon: null },
    { key: "foto",    label: t("tab_photo"), icon: I.image },
    { key: "video",   label: t("tab_video"), icon: I.video },
    { key: "pdf",     label: t("tab_pdf"),   icon: null },
    { key: "enquete", label: t("tab_poll"),  icon: I.poll },
  ];

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 1000,
      backgroundColor: isMobile ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.45)",
      display: "flex",
      alignItems: isMobile ? "flex-end" : "center",
      justifyContent: "center",
      padding: isMobile ? 0 : "16px",
    }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{
        backgroundColor: WHITE,
        borderRadius: isMobile ? "16px 16px 0 0" : 16,
        width: "100%",
        maxWidth: isMobile ? "100%" : 560,
        maxHeight: isMobile ? "92vh" : "90vh",
        overflowY: "auto",
        boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
      }}>
        {/* Mobile drag handle */}
        {isMobile && (
          <div style={{ display: "flex", justifyContent: "center", padding: "10px 0 4px" }}>
            <div style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: BORDER }} />
          </div>
        )}
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: isMobile ? "10px 16px" : "16px 20px", borderBottom: `1px solid ${BORDER}` }}>
          <h2 style={{ fontSize: 16, fontWeight: 800, color: NAVY, margin: 0 }}>{t("create_post")}</h2>
          <button onClick={onClose} aria-label={t("close")} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, display: "flex" }}>
            {I.x}
          </button>
        </div>

        {/* Author row */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: isMobile ? "12px 16px 0" : "14px 20px 0" }}>
          <Avatar src={avatarSrc} name={name} size={44} bg={companyPageId ? "#c9a84c" : "#722f37"} />
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{name}</div>
            {companyPageId
              ? <div style={{ fontSize: 12, color: "#c9a84c", fontWeight: 600 }}>{t("posting_as_company")}</div>
              : profile.username && <div style={{ fontSize: 12, color: MUTED }}>@{profile.username}</div>
            }
          </div>
        </div>

        {/* Tabs */}
        {(() => {
          const visibleTabs = isMobile ? TABS.filter(tabItem => tabItem.key !== "texto") : TABS;
          return (
            <div style={{
              display: "flex", gap: isMobile ? 6 : 4,
              paddingTop: 12,
              paddingLeft: isMobile ? 16 : 20,
              overflowX: "auto",
              scrollbarWidth: "none",
              justifyContent: isMobile ? "center" : "flex-start",
            }}>
              {visibleTabs.map(tabItem => (
                <button key={tabItem.key} onClick={() => setTab(tabItem.key)} style={{
                  display: "flex", alignItems: "center", gap: 5,
                  padding: isMobile ? "8px 16px" : "6px 14px",
                  borderRadius: 20, fontSize: 13, fontWeight: tab === tabItem.key ? 700 : 500,
                  border: `1px solid ${tab === tabItem.key ? GOLD : BORDER}`,
                  backgroundColor: tab === tabItem.key ? `${GOLD}15` : WHITE,
                  color: tab === tabItem.key ? GOLD : MUTED, cursor: "pointer", whiteSpace: "nowrap",
                  flexShrink: 0,
                }}>
                  {tabItem.icon && <span style={{ color: tab === tabItem.key ? GOLD : MUTED }}><EmojiIcon emoji={tabItem.icon} size={16} /></span>}
                  {tabItem.label}
                </button>
              ))}
              {/* Trailing spacer — padding-right is ignored in scrollable flex containers */}
              <div style={{ minWidth: isMobile ? 16 : 20, flexShrink: 0 }} />
            </div>
          );
        })()}

        {/* Body */}
        <div style={{ padding: isMobile ? "12px 16px" : "14px 20px" }}>
          {/* Always show text area for texto/foto/video/enquete */}
          {tab !== "vinho" && (
            <>
              <MentionTextArea
                autoFocus={tab === "texto"}
                value={content}
                onChange={setContent}
                placeholder={
                  tab === "texto"   ? t("post_text_placeholder") :
                  tab === "foto"    ? t("post_photo_placeholder") :
                  tab === "video"   ? t("post_video_placeholder") :
                  tab === "pdf"     ? t("post_pdf_placeholder") :
                  t("post_poll_placeholder")
                }
                rows={isMobile ? 5 : 4}
                style={{ fontSize: isMobile ? 16 : 14 }}
              />
            </>
          )}

          {/* Foto */}
          {tab === "foto" && (
            <div style={{ marginTop: 12 }}>
              {imagePreview ? (
                <div style={{ position: "relative" }}>
                  <img src={imagePreview} alt="" style={{ width: "100%", borderRadius: 10, maxHeight: 300, objectFit: "cover" }} />
                  <button onClick={() => { setImageFile(null); setImagePreview(null); }} style={{
                    position: "absolute", top: 8, right: 8, backgroundColor: "rgba(0,0,0,0.6)", border: "none",
                    borderRadius: "50%", width: 28, height: 28, cursor: "pointer", color: WHITE, fontSize: 16,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>×</button>
                </div>
              ) : (
                // Use <label> wrapping the file input instead of a <button> that
                // calls ref.current.click() — on iOS Safari, programmatic .click()
                // on a hidden file input inside a fixed overlay is blocked by
                // WebKit's trusted-gesture guard. A <label> associated with the
                // input is always treated as a direct user gesture and reliably
                // opens the photo picker on both iOS and Android.
                <label style={{
                  display: "flex", alignItems: "center", justifyContent: "center",
                  width: "100%", padding: "32px 0", backgroundColor: BG,
                  border: `2px dashed ${BORDER}`, borderRadius: 10,
                  cursor: "pointer", fontSize: 14, color: MUTED, fontFamily: "inherit",
                  boxSizing: "border-box",
                }}>
                  {t("select_photo")}
                  <input type="file" accept="image/*" style={{ display: "none" }} onChange={handleImageChange} />
                </label>
              )}
            </div>
          )}

          {/* Vídeo */}
          {tab === "video" && (
            <div style={{ marginTop: 12 }}>
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                style={{ display: "none" }}
                onChange={handleVideoChange}
              />
              {videoPreview ? (
                <div style={{ position: "relative" }}>
                  <video
                    src={videoPreview}
                    controls
                    style={{ width: "100%", maxHeight: 280, borderRadius: 10, display: "block", background: "#000" }}
                  />
                  <button
                    onClick={() => { setVideoFile(null); setVideoPreview(null); }}
                    style={{
                      position: "absolute", top: 8, right: 8,
                      backgroundColor: "rgba(0,0,0,0.6)", border: "none",
                      borderRadius: "50%", width: 28, height: 28,
                      cursor: "pointer", color: WHITE, fontSize: 16,
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}
                  >×</button>
                </div>
              ) : (
                <button
                  onClick={() => videoInputRef.current?.click()}
                  style={{
                    width: "100%", padding: "32px 0",
                    backgroundColor: BG, border: `2px dashed ${BORDER}`,
                    borderRadius: 10, cursor: "pointer", fontSize: 14,
                    color: MUTED, fontFamily: "inherit",
                  }}
                >
                  {t("select_video", { duration: VIDEO_DUR_LABEL, size: VIDEO_SIZE_LABEL })}
                </button>
              )}
            </div>
          )}

          {/* PDF */}
          {tab === "pdf" && (
            <div style={{ marginTop: 12 }}>
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf"
                style={{ display: "none" }}
                onChange={handlePdfChange}
              />
              {pdfFile ? (
                <div style={{
                  display: "flex", alignItems: "center", gap: 12,
                  padding: "14px 16px", borderRadius: 12,
                  border: `2px solid ${GOLD}55`,
                  background: `${GOLD}08`,
                }}>
                  <span style={{ fontSize: 32 }}><Icon name="file" size={32} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pdfFile.name}</div>
                    <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{(pdfFile.size / 1024 / 1024).toFixed(1)} MB · PDF</div>
                  </div>
                  <button
                    onClick={() => { setPdfFile(null); if (pdfInputRef.current) pdfInputRef.current.value = ""; }}
                    style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, fontSize: 20, lineHeight: 1, flexShrink: 0 }}
                  >×</button>
                </div>
              ) : (
                <label style={{
                  display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column",
                  width: "100%", padding: "32px 0", backgroundColor: BG,
                  border: `2px dashed ${BORDER}`, borderRadius: 10,
                  cursor: "pointer", fontSize: 14, color: MUTED, fontFamily: "inherit", gap: 8,
                  boxSizing: "border-box",
                }}>
                  <span style={{ fontSize: 32 }}><Icon name="file" size={32} /></span>
                  <span>{t("select_pdf")}</span>
                  <input ref={pdfInputRef} type="file" accept="application/pdf" style={{ display: "none" }} onChange={handlePdfChange} />
                </label>
              )}
            </div>
          )}

          {/* Enquete */}
          {tab === "enquete" && (
            <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: GOLD, textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 2 }}>{t("poll_options_heading")}</div>
              {pollOptions.map((opt, i) => (
                <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <div style={{ width: 28, height: 28, borderRadius: "50%", backgroundColor: `${GOLD}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, color: GOLD, flexShrink: 0 }}>{i + 1}</div>
                  <input aria-label={t("poll_option_placeholder", { n: i + 1 })}
                    value={opt}
                    onChange={e => setPollOptions(prev => prev.map((o, j) => j === i ? e.target.value : o))}
                    placeholder={t("poll_option_placeholder", { n: i + 1 })}
                    style={{ flex: 1, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "8px 12px", fontSize: 13, outline: "none", fontFamily: "inherit" }}
                  />
                  {pollOptions.length > 2 && (
                    <button onClick={() => setPollOptions(prev => prev.filter((_, j) => j !== i))} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, fontSize: 16 }}>×</button>
                  )}
                </div>
              ))}
              {pollOptions.length < 15 && (
                <button onClick={() => setPollOptions(prev => [...prev, ""])} style={{
                  background: "none", border: `1px dashed ${BORDER}`, borderRadius: 8, padding: "8px 12px",
                  fontSize: 13, color: MUTED, cursor: "pointer", textAlign: "left", fontFamily: "inherit",
                }}>{t("add_poll_option")}</button>
              )}
              {/* Duration picker */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
                <span style={{ fontSize: 13, color: MUTED }}>{t("poll_duration")}</span>
                <div style={{ position: "relative" }}>
                  <button
                    onClick={() => setPollDurationOpen(o => !o)}
                    style={{ border: `1px solid ${BORDER}`, borderRadius: 8, padding: "6px 12px", fontSize: 13, background: "white", cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 6 }}
                  >
                    {POLL_DURATION_OPTIONS.find(d => d.days === pollDurationDays)?.label ?? ""} <span style={{ fontSize: 10 }}>▾</span>
                  </button>
                  {pollDurationOpen && (
                    <div style={{ position: "absolute", top: "100%", left: 0, backgroundColor: "white", border: `1px solid ${BORDER}`, borderRadius: 8, boxShadow: "0 4px 16px rgba(0,0,0,0.12)", zIndex: 100, minWidth: 120, marginTop: 2 }}>
                      {POLL_DURATION_OPTIONS.map(d => (
                        <button key={d.days} onClick={() => { setPollDurationDays(d.days); setPollDurationOpen(false); }}
                          style={{ display: "block", width: "100%", padding: "9px 14px", background: d.days === pollDurationDays ? `${GOLD}15` : "none", border: "none", textAlign: "left", fontSize: 13, cursor: "pointer", color: d.days === pollDurationDays ? GOLD : NAVY, fontWeight: d.days === pollDurationDays ? 700 : 400, fontFamily: "inherit" }}>
                          {d.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {/* Allow multiple toggle */}
              <div
                onClick={() => setPollAllowMultiple(v => !v)}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4, padding: "10px 12px", borderRadius: 10, border: `1px solid ${BORDER}`, cursor: "pointer", userSelect: "none" }}
              >
                <span style={{ fontSize: 13, color: NAVY }}>{t("allow_multiple_answers")}</span>
                <div style={{
                  width: 44, height: 24, borderRadius: 12, transition: "background 0.2s",
                  background: pollAllowMultiple ? GOLD : "#d1d5db", position: "relative", flexShrink: 0,
                }}>
                  <div style={{
                    position: "absolute", top: 2, left: pollAllowMultiple ? 22 : 2,
                    width: 20, height: 20, borderRadius: "50%", background: "white",
                    transition: "left 0.2s", boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
                  }} />
                </div>
              </div>
            </div>
          )}

          {/* Avaliação de Vinho */}
          {tab === "vinho" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Wine photo */}
              {wineImagePreview ? (
                <div style={{ position: "relative" }}>
                  <img src={wineImagePreview} alt="" style={{ width: "100%", borderRadius: 10, maxHeight: 200, objectFit: "cover" }} />
                  <button onClick={() => { setWineImageFile(null); setWineImagePreview(null); }} style={{
                    position: "absolute", top: 8, right: 8, backgroundColor: "rgba(0,0,0,0.6)", border: "none",
                    borderRadius: "50%", width: 28, height: 28, cursor: "pointer", color: WHITE, fontSize: 16,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>×</button>
                </div>
              ) : (
                <label style={{
                  display: "flex", alignItems: "center", justifyContent: "center",
                  width: "100%", padding: "18px 0", backgroundColor: BG,
                  border: `2px dashed ${BORDER}`, borderRadius: 10,
                  cursor: "pointer", fontSize: 13, color: MUTED, fontFamily: "inherit",
                  gap: 6, boxSizing: "border-box",
                }}>
                  {t("add_wine_label_photo")}
                  <input type="file" accept="image/*" style={{ display: "none" }} onChange={handleWineImageChange} />
                </label>
              )}
              {/* Nome do vinho */}
              <input aria-label={t("wine_name")} value={wineName} onChange={e => setWineName(e.target.value)} placeholder={t("wine_name")} style={{ border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: isMobile ? 16 : 14, outline: "none", fontFamily: "inherit" }} />
              {/* Uva e Safra */}
              <div style={{ display: "flex", gap: 8 }}>
                <input aria-label={t("wine_grape")} value={wineGrape} onChange={e => setWineGrape(e.target.value)} placeholder={t("wine_grape")} style={{ flex: 3, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: isMobile ? 16 : 14, outline: "none", fontFamily: "inherit", minWidth: 0 }} />
                <input aria-label={t("wine_vintage")} value={wineSafra} onChange={e => setWineSafra(e.target.value)} placeholder={t("wine_vintage")} style={{ flex: 1, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: isMobile ? 16 : 14, outline: "none", fontFamily: "inherit", minWidth: 0 }} maxLength={4} />
              </div>
              {/* Produtor e País */}
              <div style={{ display: "flex", gap: 8 }}>
                <input aria-label={t("wine_producer")} value={wineProducer} onChange={e => setWineProducer(e.target.value)} placeholder={t("wine_producer")} style={{ flex: 1, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: isMobile ? 16 : 14, outline: "none", fontFamily: "inherit", minWidth: 0 }} />
                <input aria-label={t("wine_country")} value={wineCountry} onChange={e => setWineCountry(e.target.value)} placeholder={t("wine_country")} style={{ flex: 1, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: isMobile ? 16 : 14, outline: "none", fontFamily: "inherit", minWidth: 0 }} />
              </div>
              {/* Região */}
              <input aria-label={t("wine_region")} value={wineRegion} onChange={e => setWineRegion(e.target.value)} placeholder={t("wine_region")} style={{ border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: isMobile ? 16 : 14, outline: "none", fontFamily: "inherit" }} />
              {/* EAN */}
              <input aria-label={t("wine_ean")} value={wineEan} onChange={e => setWineEan(e.target.value)} placeholder={t("wine_ean")} style={{ border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: isMobile ? 15 : 14, outline: "none", fontFamily: "inherit" }} />
              {/* Pontuação */}
              <div style={{ background: BG, borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <label style={{ fontSize: 13, fontWeight: 700, color: NAVY }}>{t("wine_score")}</label>
                  <span style={{ fontSize: 18, fontWeight: 900, color: GOLD }}>{wineScore}/100</span>
                </div>
                <input type="range" min={0} max={100} value={wineScore} onChange={e => setWineScore(Number(e.target.value))}
                  style={{ width: "100%", accentColor: GOLD, height: isMobile ? 6 : 4 }} />
                <div style={{ display: "flex", gap: 4, marginTop: 8, alignItems: "center" }}>
                  {[1,2,3,4,5].map(s => (
                    <span key={s} style={{ fontSize: isMobile ? 24 : 20, color: s <= Math.round(wineScore / 20) ? GOLD : "#ddd", lineHeight: 1 }}>⭐</span>
                  ))}
                  <span style={{ fontSize: 12, color: MUTED, marginLeft: 6 }}>
                    {wineScore >= 95 ? t("wine_score_legendary") : wineScore >= 90 ? t("wine_score_excellent") : wineScore >= 85 ? t("wine_score_very_good") : wineScore >= 80 ? t("wine_score_good") : t("wine_score_fair")}
                  </span>
                </div>
              </div>
              {/* Notas */}
              <textarea aria-label={t("wine_notes_placeholder")} value={wineNotes} onChange={e => setWineNotes(e.target.value)} placeholder={t("wine_notes_placeholder")} rows={3} style={{ border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: isMobile ? 15 : 14, outline: "none", resize: "none", fontFamily: "inherit" }} />
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: isMobile ? "12px 16px 20px" : "12px 20px", borderTop: `1px solid ${BORDER}` }}>
          <button onClick={onClose} style={{ background: "none", border: `1px solid ${BORDER}`, borderRadius: 8, padding: isMobile ? "11px 20px" : "9px 20px", fontSize: 14, fontWeight: 600, color: MUTED, cursor: "pointer" }}>{t("cancel")}</button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit() || submitting}
            style={{
              backgroundColor: canSubmit() ? GOLD : `${GOLD}55`,
              color: NAVY, fontWeight: 800, fontSize: 14, border: "none",
              borderRadius: 8, padding: isMobile ? "11px 32px" : "9px 28px",
              cursor: canSubmit() ? "pointer" : "default", flex: isMobile ? 1 : undefined,
              fontFamily: "inherit",
            }}
          >
            {submitting ? t("publishing") : t("publish")}
          </button>
        </div>
      </div>
    </div>
  );
}


/* ─── AppShell ───────────────────────────── */
export function AppShell({ children, onPostCreated }: { children: React.ReactNode; onPostCreated?: () => void }) {
  const { t, i18n: i18nHook } = useTranslation();
  const { profile, user, signOut, activeCompany, setActiveCompany } = useAuth();
  useGuestStatusSync();
  useCorporateAccessSync();
  useCompanyWallets(user?.id); // initializes the saved wallet selection for reveals on any market entry
  const { hasFeature } = usePermissions();
  const { hasNewPost: hasNewMarketPost } = useMarketFeedBadge();

  const NAV_ITEMS = [
    { path: "/app",               label: t("nav_feed"),          icon: I.home },
    { path: "/app/mercado",       label: t("nav_market"),        icon: I.market },
    { path: "/app/mercado-ia",    label: t("nav_market_ai"),     icon: I.ia },
    { path: "/app/artigos",       label: t("nav_articles"),      icon: I.article },
    { path: "/app/oportunidades", label: t("nav_opportunities"), icon: I.brief },
    { path: "/app/mensagens",     label: t("nav_messages"),      icon: I.msg },
    { path: "/app/grupos",        label: t("nav_groups"),        icon: I.group },
    { path: "/app/vinhos",        label: t("nav_wine_reviews"),  icon: I.wine },
    { path: "/app/notificacoes",  label: t("nav_notifications"), icon: I.bell },
  ];

  const NOTIF_TYPE_META: Record<string, { Icon: React.ElementType; color: string; label: string }> = {
    like:           { Icon: Heart,           color: "#e74c3c", label: t("notif_liked_post") },
    comment:        { Icon: MessageCircle,   color: "#3498db", label: t("notif_commented_post") },
    comment_reply:  { Icon: CornerDownRight, color: "#8b5cf6", label: t("notif_replied_comment") },
    comment_like:   { Icon: Heart,           color: "#e74c3c", label: t("notif_liked_comment") },
    follow:         { Icon: UserPlus,        color: "#2ecc71", label: t("notif_started_following") },
    company_follow: { Icon: UserPlus,        color: "#2ecc71", label: t("notif_started_following_company") },
    connection:     { Icon: Users,           color: GOLD,      label: t("notif_connection_request") },
    mention:        { Icon: AtSign,          color: "#9b59b6", label: t("notif_mentioned_you") },
    group_request:  { Icon: UserCheck,       color: "#7c3aed", label: t("notif_group_join_request") },
    group_approved: { Icon: UserCheck,       color: "#16a34a", label: t("notif_group_join_approved") },
    poll_vote:      { Icon: BarChart2,       color: "#0ea5e9", label: t("notif_poll_vote") },
  };

  const buildDropdownNotifMessage = (notif: WebNotification, fallbackLabel: string): string => {
    if (notif.type === "connection" && notif.connection_event === "accepted") {
      return t("notif_connection_accepted", { defaultValue: "aceitou seu pedido de conexão" });
    }
    const wine = notif.wine_name?.trim();
    if (wine) {
      const isCompany = !!notif.target_company_id;
      if (notif.type === "like")
        return isCompany ? t("notif_liked_wine_rating_company", { wine }) : t("notif_liked_wine_rating", { wine });
      if (notif.type === "comment")
        return isCompany ? t("notif_commented_wine_rating_company", { wine }) : t("notif_commented_wine_rating", { wine });
    }
    return fallbackLabel;
  };

  const [location, setLocation] = useLocation();
  const [stats, setStats]           = useState({ connections: 0, followers: 0, following: 0 });
  const [companyPages, setCompanyPages] = useState<WebCompanyPage[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const windowWidth = useWindowWidth();
  const isMobile = windowWidth < 768;
  const [userMenuOpen, setUserMenuOpen]   = useState(false);
  const [search, setSearch] = useState("");
  const [peopleModal, setPeopleModal] = useState<{ title: string; list: ProfilePerson[] } | null>(null);
  const [peopleSearch, setPeopleSearch] = useState("");

  const displayName = profile?.full_name ?? user?.email?.split("@")[0] ?? t("shell_user_fallback");
  const username    = profile?.username ? `@${profile.username}` : "";
  const userId      = profile?.id ?? user?.id ?? "";

  const [isRepresentative, setIsRepresentative] = useState(false);

  useEffect(() => {
    if (!userId) return;
    if ((profile as unknown as { is_admin?: boolean } | null)?.is_admin) { setIsRepresentative(true); return; }
    supabase.from("user_badges").select("id").eq("user_id", userId).in("badge_key", ["representante", "embaixador"]).limit(1).maybeSingle()
      .then(({ data }) => { if (data) setIsRepresentative(true); });
  }, [userId, profile]);

  const [notifItems, setNotifItems] = useState<WebNotification[]>([]);
  const [notifOpen, setNotifOpen]   = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const unreadCount = notifItems.filter(n => !n.read).length;

  const [chatUnreadTotal, setChatUnreadTotal] = useState(0);
  // Ref keeps the set of conversation IDs the user belongs to (updated on each fetch)
  const chatConvIdsRef   = useRef<Set<string>>(new Set());
  const chatChannelRef   = useRef<ReturnType<typeof supabase.channel> | null>(null);
  // Both profile.id and user.id are checked — senderId can be stored as either depending on path
  const senderSelfIds    = useRef<Set<string>>(new Set());

  // In-app toast for incoming messages when user is not on a chat screen
  const [chatToast, setChatToast] = useState<{ senderName: string; senderAvatar: string | null; preview: string; convId: string } | null>(null);
  const chatToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mini chat panel (desktop right column)
  const [miniChatConvs, setMiniChatConvs] = useState<WebConversation[]>([]);
  const [miniChatPulseId, setMiniChatPulseId] = useState<string | null>(null);
  const miniChatPulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Ref so the Realtime handler (closed over userId only) can call the latest load function
  const loadMiniChatRef = useRef<(() => Promise<void>) | null>(null);

  const loadNotifs = useCallback(async () => {
    if (!userId) return;
    setNotifLoading(true);
    const data = await fetchWebNotifications(userId, activeCompany?.id ?? null);
    setNotifItems(data);
    setNotifLoading(false);
  }, [userId, activeCompany?.id]);

  useEffect(() => { loadNotifs(); }, [loadNotifs]);

  // Keep senderSelfIds up-to-date so the realtime filter can exclude own messages
  useEffect(() => {
    const ids = new Set<string>();
    if (profile?.id) ids.add(profile.id);
    if (user?.id)    ids.add(user.id);
    senderSelfIds.current = ids;
  }, [profile?.id, user?.id]);

  // Decrement badge + sync mini panel when MensagensPage/GrupoChatPage opens a conversation
  useEffect(() => {
    const handler = (e: Event) => {
      const { count, convId } = (e as CustomEvent<{ count: number; convId?: string }>).detail;
      if (count > 0) setChatUnreadTotal(prev => Math.max(0, prev - count));
      if (convId) {
        setMiniChatConvs(prev => prev.map(c => c.id === convId ? { ...c, unread_count: 0 } : c));
      }
    };
    window.addEventListener("chat-conv-read", handler);
    return () => window.removeEventListener("chat-conv-read", handler);
  }, []);

  // Refresh chat unread count on mount, identity change and navigation (but NOT while on chat)
  useEffect(() => {
    if (!userId) return;
    const onChat = location.startsWith("/app/mensagens") || location.startsWith("/app/grupos");
    if (onChat) {
      // User is on a chat screen — badge decrements via chat-conv-read events, no need to zero
      return;
    }
    fetchWebConversations(userId, activeCompany?.id ?? null).then(convos => {
      const total = convos.reduce((sum, c) => sum + (c.unread_count ?? 0), 0);
      setChatUnreadTotal(total);
      chatConvIdsRef.current = new Set(convos.map(c => c.id));
    });
  }, [userId, activeCompany?.id, location]);

  // Mini chat panel: load conversations (up to 8) and keep ref fresh for Realtime handler
  const loadMiniChatConvs = useCallback(async () => {
    if (!userId) return;
    const convos = await fetchWebConversations(userId, activeCompany?.id ?? null);
    setMiniChatConvs(convos.slice(0, 8));
  }, [userId, activeCompany?.id]);

  useEffect(() => {
    loadMiniChatRef.current = loadMiniChatConvs;
  }, [loadMiniChatConvs]);

  useEffect(() => {
    if (!userId || location.startsWith("/app/mensagens")) return;
    loadMiniChatConvs();
  }, [userId, activeCompany?.id, location, loadMiniChatConvs]);

  // Refresh mini panel when the user sends a message (own messages don't trigger Realtime)
  useEffect(() => {
    const handler = () => { void loadMiniChatConvs(); };
    window.addEventListener("chat-message-sent", handler);
    return () => window.removeEventListener("chat-message-sent", handler);
  }, [loadMiniChatConvs]);

  // Realtime: increment badge immediately when a new message arrives from someone else
  useEffect(() => {
    if (!userId) return;
    if (chatChannelRef.current) return;

    chatChannelRef.current = supabase
      .channel(`appshell-chat:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        (payload) => {
          const msg = payload.new as { sender_id?: string; conversation_id?: string };
          const isSelf = senderSelfIds.current.has(msg.sender_id ?? "");
          const inMyConv = chatConvIdsRef.current.has(msg.conversation_id ?? "");
          if (!isSelf && inMyConv) {
            const convId = (msg as any).conversation_id as string | undefined;
            // Refresh mini chat panel and pulse the incoming conversation badge
            void loadMiniChatRef.current?.().then(() => {
              if (convId) {
                setMiniChatPulseId(convId);
                if (miniChatPulseTimerRef.current) clearTimeout(miniChatPulseTimerRef.current);
                miniChatPulseTimerRef.current = setTimeout(() => setMiniChatPulseId(null), 1200);
              }
            });
            // Only badge + toast if the user isn't actively looking at chat right now
            const onChat = window.location.pathname.includes("/app/mensagens") ||
                           window.location.pathname.includes("/app/grupos");
            if (!onChat) {
              setChatUnreadTotal(prev => prev + 1);
              // Show in-app toast notification with sender info
              const senderId = (msg as any).sender_id as string | undefined;
              const rawContent = (msg as any).content as string | undefined ?? "";
              void (async () => {
                const { data: sp } = await supabase
                  .from("profiles")
                  .select("full_name, avatar_url")
                  .eq("id", senderId ?? "")
                  .maybeSingle();
                const preview = rawContent.startsWith("[attachment]:")
                  ? `📎 ${t("shell_attachment")}`
                  : rawContent || `🎤 ${t("shell_voice_note")}`;
                if (chatToastTimerRef.current) clearTimeout(chatToastTimerRef.current);
                setChatToast({
                  senderName:   (sp as any)?.full_name ?? t("shell_someone"),
                  senderAvatar: (sp as any)?.avatar_url ?? null,
                  preview:      preview.slice(0, 60),
                  convId:       convId ?? "",
                });
                chatToastTimerRef.current = setTimeout(() => setChatToast(null), 5000);
              })();
            }
          }
        },
      )
      .subscribe();

    return () => {
      if (chatChannelRef.current) {
        supabase.removeChannel(chatChannelRef.current);
        chatChannelRef.current = null;
      }
    };
  }, [userId]);

  useEffect(() => {
    if (!notifOpen) return;
    const handle = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [notifOpen]);

  const handleMarkAllRead = async () => {
    if (!userId) return;
    setNotifItems(prev => prev.map(n => ({ ...n, read: true })));
    await markAllWebNotificationsRead(userId, activeCompany?.id ?? null);
  };

  const handleNotifRead = async (notif: WebNotification) => {
    if (!notif.read) {
      setNotifItems(prev => prev.map(n => n.id === notif.id ? { ...n, read: true } : n));
      await markWebNotificationRead(notif.id);
    }
    if (notif.post_id) {
      const commentParam = notif.comment_id ? `?commentId=${notif.comment_id}` : "";
      setLocation(`/app/posts/${notif.post_id}${commentParam}`);
    } else if (notif.type === "connection" && notif.actor?.id) setLocation(`/app/usuario/${notif.actor.id}`);
    else setLocation("/app/notificacoes");
    setNotifOpen(false);
  };

  useEffect(() => {
    if (!userId) return;
    fetchProfileStats(userId, true).then(setStats);
    fetchWebCompanyPages(userId).then(setCompanyPages);
  }, [userId]);

  // Refresh stats on every navigation so counts stay current after follow/connect actions
  useEffect(() => {
    if (!userId) return;
    fetchProfileStats(userId).then(setStats);
  }, [userId, location]);

  const handleSignOut = async () => {
    await signOut();
    // Navigation is handled by PrivateRoute's useEffect after session clears in React state
  };

  const openConnections = async () => {
    const list = await fetchConnectionsList(userId);
    setPeopleModal({ title: t("connections"), list });
  };
  const openFollowers = async () => {
    const list = await fetchFollowersList(userId);
    setPeopleModal({ title: t("followers"), list });
  };
  const openFollowing = async () => {
    const list = await fetchFollowingList(userId);
    setPeopleModal({ title: t("following"), list });
  };

  const handlePostCreated = useCallback(() => {
    onPostCreated?.();
  }, [onPostCreated]);

  // Allow any page to open the create post modal via custom event
  useEffect(() => {
    const handler = () => setShowCreateModal(true);
    window.addEventListener("ibhub:openCreatePost", handler);
    return () => window.removeEventListener("ibhub:openCreatePost", handler);
  }, []);

  const activeName   = activeCompany ? activeCompany.name : displayName;
  const activeAvatar = activeCompany ? activeCompany.avatar_url : profile?.avatar_url;

  const currentNavItems = activeCompany ? [
    { path: "/app",               label: t("company_nav_home"),    icon: I.home },
    { path: "/app/mensagens",     label: t("company_nav_chat"),    icon: I.msg },
    { path: "/app/oportunidades", label: t("nav_opportunities"),   icon: I.brief },
    { path: `/app/empresa/${activeCompany.id}`, label: t("company_nav_profile"), icon: I.company },
  ] : NAV_ITEMS;

  const isBuscaPage = location.startsWith("/app/busca");

  // Width of the central feed column (where the post composer lives) so the
  // header search bar can match it and left-align above the composer. The feed
  // lives inside the 1180px container, after the 250px sidebar + 20px gap, and —
  // in personal mode on wide screens — is bounded on the right by a 16px gap +
  // the 300px suggestions panel.
  const headerContainerW = Math.min(windowWidth, 1180);
  const headerFeedAreaW = headerContainerW - 32 /* body padding */ - 250 /* sidebar */ - 20 /* gap */;
  const headerRightPanelShown = !activeCompany && windowWidth >= 1024;
  const headerFeedColumnW = Math.max(220, headerRightPanelShown ? headerFeedAreaW - 16 - 300 : headerFeedAreaW);

  return (
    <div style={{ minHeight: "100vh", backgroundColor: isMobile ? "#f2f3f5" : BG, fontFamily: "'Inter', -apple-system, sans-serif" }}>
      {/* ── Top bar ────────────────────────── */}
      <header style={{
        backgroundColor: WHITE, borderBottom: `1px solid ${BORDER}`,
        position: "sticky", top: 0, zIndex: 200, height: 56,
      }}>
        {/* Inner container — same max-width as the feed so logo/search align with content */}
        <div style={{
          maxWidth: 1180, margin: "0 auto", height: "100%", width: "100%",
          display: "flex", alignItems: "center",
          padding: isMobile ? "0 12px" : "0 24px",
          gap: isMobile ? 8 : 16,
          position: "relative",
          boxSizing: "border-box",
        }}>
        {/* Logo + search — desktop: the search bar matches the width of the feed
            column (post composer) and left-aligns above it; the logo sits just to
            its left, over the sidebar/gap area. */}
        {!isMobile && !isBuscaPage ? (
          <>
            {/* Logo zone — width = sidebar (250) + gap (20) − header padding (24) − inter-gap (16),
                with the logo right-aligned so it sits immediately left of the feed column. */}
            <div style={{ width: 246, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
              <img src={`${import.meta.env.BASE_URL}logo-ibhub.png`} alt="ibhub" onClick={() => setLocation("/app")} style={{ height: 28, cursor: "pointer", flexShrink: 0, objectFit: "contain" }} />
            </div>
            {/* Search — same width as the feed column, left-aligned above the composer */}
            <div
              style={{ flex: `0 1 ${headerFeedColumnW}px`, minWidth: 0, display: "flex", alignItems: "center", gap: 8, backgroundColor: "#f2f2ed", borderRadius: 24, padding: "7px 14px", cursor: "text" }}
              onClick={() => setLocation("/app/busca")}
            >
              {I.search}
              <input aria-label={t("search_placeholder")}
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && search.trim()) setLocation("/app/busca"); }}
                onClick={e => { e.stopPropagation(); setLocation("/app/busca"); }}
                placeholder={t("search_placeholder")}
                readOnly
                style={{ border: "none", background: "none", outline: "none", fontSize: 13, color: NAVY, width: "100%", cursor: "pointer" }}
              />
            </div>
          </>
        ) : isBuscaPage && !isMobile ? (
          /* Busca page (desktop): logo absolutely centered, no search bar */
          <div style={{ position: "absolute", left: "50%", transform: "translateX(-50%)" }}>
            <img src={`${import.meta.env.BASE_URL}logo-ibhub.png`} alt="ibhub" onClick={() => setLocation("/app")} style={{ height: 28, cursor: "pointer", flexShrink: 0, objectFit: "contain" }} />
          </div>
        ) : (
          /* Mobile: logo left-aligned in flow */
          <img src={`${import.meta.env.BASE_URL}logo-ibhub.png`} alt="ibhub" onClick={() => setLocation("/app")} style={{ height: 28, cursor: "pointer", flexShrink: 0, objectFit: "contain" }} />
        )}

        <div style={{ flex: 1 }} />

        {/* Mobile search icon — hidden on busca page */}
        {isMobile && !isBuscaPage && (
          <button onClick={() => setLocation("/app/busca")} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, display: "flex", alignItems: "center", padding: 6 }} title={t("search")}>{I.search}</button>
        )}

        {!isMobile && profile?.is_admin && (
          <button onClick={() => setLocation("/admin")} style={{ background: "none", border: `1px solid ${GOLD}55`, borderRadius: 7, padding: "5px 10px", fontSize: 12, fontWeight: 700, color: GOLD, cursor: "pointer", flexShrink: 0 }}>{t("admin_label")}</button>
        )}

        {/* ── Notification Bell ── */}
        <div ref={notifRef} style={{ position: "relative", flexShrink: 0 }}>
          <button
            onClick={() => {
              if (isMobile) {
                setLocation("/app/notificacoes");
              } else {
                setNotifOpen(o => !o);
                if (!notifOpen) loadNotifs();
              }
            }}
            style={{ background: "none", border: "none", cursor: "pointer", color: notifOpen ? GOLD : MUTED, display: "flex", alignItems: "center", padding: 4, position: "relative" }}
            title={t("nav_notifications")}
          >
            {I.bell}
            {unreadCount > 0 && (
              <span style={{
                position: "absolute", top: -1, right: -1,
                background: "#e74c3c", color: WHITE,
                borderRadius: "50%", minWidth: 16, height: 16,
                fontSize: 10, fontWeight: 800,
                display: "flex", alignItems: "center", justifyContent: "center",
                border: `2px solid ${WHITE}`, lineHeight: 1,
                padding: unreadCount > 9 ? "0 3px" : "0",
              }}>
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {/* Dropdown panel — desktop only */}
          {notifOpen && !isMobile && (
            <div style={{
              position: "absolute", right: 0, top: "calc(100% + 10px)",
              width: 360, maxWidth: "calc(100vw - 24px)",
              backgroundColor: WHITE, border: `1px solid ${BORDER}`,
              borderRadius: 14, boxShadow: "0 8px 32px rgba(0,0,0,0.14)",
              zIndex: 400, overflow: "hidden",
            }}>
              {/* Panel header */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px 10px", borderBottom: `1px solid ${BORDER}` }}>
                <span style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>
                  {t("nav_notifications")}
                  {unreadCount > 0 && (
                    <span style={{ marginLeft: 8, background: GOLD, color: WHITE, borderRadius: 10, fontSize: 11, fontWeight: 700, padding: "2px 7px" }}>
                      {unreadCount}
                    </span>
                  )}
                </span>
                {unreadCount > 0 && (
                  <button onClick={handleMarkAllRead} style={{ background: "none", border: "none", cursor: "pointer", color: GOLD, fontSize: 12, fontWeight: 700, fontFamily: "inherit" }}>
                    {t("mark_all_read")}
                  </button>
                )}
              </div>

              {/* List */}
              <div style={{ maxHeight: 380, overflowY: "auto" }}>
                {notifLoading ? (
                  <div style={{ textAlign: "center", padding: "32px 0", color: MUTED, fontSize: 13 }}>{t("loading")}</div>
                ) : notifItems.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "40px 0" }}>
                    <div style={{ fontSize: 36, marginBottom: 10 }}><Icon name="bell" size={36} /></div>
                    <p style={{ fontSize: 13, color: MUTED, margin: 0 }}>{t("all_caught_up")}</p>
                  </div>
                ) : notifItems.slice(0, 8).map(n => {
                  const meta = NOTIF_TYPE_META[n.type] ?? { Icon: BellIcon, color: GOLD, label: t("shell_new_notification") };
                  const { Icon: NotifIcon, color: iconColor, label: typeLabel } = meta;
                  const actorName = n.actor?.full_name ?? t("shell_someone");
                  const label = buildDropdownNotifMessage(n, typeLabel);
                  const timeDiff = () => {
                    const mins = Math.floor((Date.now() - new Date(n.created_at).getTime()) / 60000);
                    if (mins < 1) return t("now");
                    if (mins < 60) return `${mins}m`;
                    const hrs = Math.floor(mins / 60);
                    if (hrs < 24) return `${hrs}h`;
                    return `${Math.floor(hrs / 24)}d`;
                  };
                  return (
                    <div
                      key={n.id}
                      onClick={() => handleNotifRead(n)}
                      style={{
                        display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 16px",
                        background: n.read ? WHITE : `${GOLD}0d`,
                        borderBottom: `1px solid ${BORDER}`,
                        cursor: "pointer", transition: "background 0.12s",
                      }}
                      onMouseEnter={e => (e.currentTarget.style.background = "#f8f7f3")}
                      onMouseLeave={e => (e.currentTarget.style.background = n.read ? WHITE : `${GOLD}0d`)}
                    >
                      {/* Avatar + icon badge */}
                      <div style={{ position: "relative", flexShrink: 0 }}>
                        {n.actor?.avatar_url ? (
                          <img src={n.actor.avatar_url} alt={actorName} style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover" }} />
                        ) : (
                          <div style={{ width: 44, height: 44, borderRadius: "50%", background: NAVY, color: WHITE, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 700 }}>
                            {actorName.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <span style={{ position: "absolute", bottom: -2, right: -2, background: iconColor, borderRadius: "50%", width: 18, height: 18, display: "flex", alignItems: "center", justifyContent: "center", border: `1.5px solid ${WHITE}` }}>
                          <NotifIcon size={10} color="#fff" strokeWidth={2.5} />
                        </span>
                      </div>

                      {/* Text */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 13, color: NAVY, lineHeight: 1.45 }}>
                          <strong>{actorName}</strong> {label}
                        </p>
                        <p style={{ margin: "3px 0 0", fontSize: 11, color: MUTED }}>{timeDiff()}</p>
                      </div>

                      {/* Unread dot */}
                      {!n.read && (
                        <div style={{ width: 9, height: 9, borderRadius: "50%", background: GOLD, flexShrink: 0, marginTop: 5 }} />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Footer link */}
              <div style={{ borderTop: `1px solid ${BORDER}`, padding: "10px 16px", textAlign: "center" }}>
                <button
                  onClick={() => { setNotifOpen(false); setLocation("/app/notificacoes"); }}
                  style={{ background: "none", border: "none", cursor: "pointer", color: GOLD, fontSize: 13, fontWeight: 700, fontFamily: "inherit" }}
                >
                  {t("view_all_notifications")}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Create post (mobile gold + button) ── */}
        {isMobile && (
          <button
            onClick={() => setShowCreateModal(true)}
            style={{
              width: 34, height: 34, borderRadius: "50%",
              backgroundColor: GOLD, border: "none",
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer", flexShrink: 0,
              boxShadow: "0 2px 8px rgba(201,168,76,0.4)",
            }}
            title={t("create_post")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
        )}

        {/* ── Profile / Company dropdown ── */}
        <div style={{ position: "relative", flexShrink: 0 }}>
          <button
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            style={{ background: "none", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, padding: "2px 4px", borderRadius: 8 }}
          >
            <Avatar src={activeAvatar} name={activeName} size={34} />
            {I.chevDown}
          </button>

          {userMenuOpen && (
            <div style={{
              position: "absolute", right: 0, top: "calc(100% + 8px)",
              backgroundColor: WHITE, border: `1px solid ${BORDER}`,
              borderRadius: 12, minWidth: 230,
              boxShadow: "0 8px 32px rgba(0,0,0,0.13)", zIndex: 300,
              overflow: "hidden",
            }}>
              {/* ── Perfil Pessoal ── */}
              <div style={{ padding: "4px 4px 0" }}>
                <button
                  onClick={() => { setActiveCompany(null); setUserMenuOpen(false); }}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, width: "100%",
                    padding: "10px 12px", border: "none", borderRadius: 8, cursor: "pointer", textAlign: "left",
                    backgroundColor: !activeCompany ? `${GOLD}12` : "transparent",
                    fontFamily: "inherit",
                  }}
                >
                  <Avatar src={profile?.avatar_url} name={displayName} size={36} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: !activeCompany ? GOLD : NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayName}</div>
                    <div style={{ fontSize: 11, color: MUTED }}>{t("personal_profile")}</div>
                  </div>
                  {!activeCompany && <span style={{ color: GOLD, fontSize: 14 }}>✓</span>}
                </button>
              </div>

              {/* ── Perfil Empresarial ── */}
              <div style={{ padding: "0 4px" }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: MUTED, letterSpacing: 0.8, padding: "8px 12px 4px", textTransform: "uppercase" }}>
                  {t("shell_business_profile_section")}
                </div>
                {companyPages.length === 0 && (
                  <div style={{ padding: "6px 12px 4px", fontSize: 12, color: MUTED, fontStyle: "italic" }}>
                    {t("shell_no_company_pages")}
                  </div>
                )}
                {companyPages.map(cp => (
                  <button
                    key={cp.id}
                    onClick={() => { setActiveCompany(cp); setUserMenuOpen(false); setLocation(`/app/empresa/${cp.id}`); }}
                    style={{
                      display: "flex", alignItems: "center", gap: 10, width: "100%",
                      padding: "8px 12px", border: "none", borderRadius: 8, cursor: "pointer", textAlign: "left",
                      backgroundColor: activeCompany?.id === cp.id ? `${GOLD}12` : "transparent",
                      fontFamily: "inherit",
                    }}
                  >
                    <Avatar src={cp.avatar_url} name={cp.name} size={32} bg={GOLD} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: activeCompany?.id === cp.id ? GOLD : NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cp.name}</div>
                      <div style={{ fontSize: 11, color: MUTED }}>{t("business_page")}</div>
                    </div>
                    {activeCompany?.id === cp.id && <span style={{ color: GOLD, fontSize: 14 }}>✓</span>}
                  </button>
                ))}
                {hasFeature("Criar Página Empresa") ? (
                  <button
                    onClick={() => { setUserMenuOpen(false); setLocation("/app/criar-empresa"); }}
                    style={{
                      display: "flex", alignItems: "center", gap: 8, width: "100%",
                      padding: "7px 12px", border: "none", borderRadius: 8, cursor: "pointer", textAlign: "left",
                      backgroundColor: "transparent", fontFamily: "inherit",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.backgroundColor = `${GOLD}12`)}
                    onMouseLeave={e => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    <span style={{ fontSize: 15, width: 20, textAlign: "center", color: GOLD, fontWeight: 900 }}>+</span>
                    <span style={{ fontSize: 13, fontWeight: 600, color: GOLD }}>{t("create_new_page")}</span>
                  </button>
                ) : (
                  <button
                    onClick={() => { setUserMenuOpen(false); setLocation("/assinar"); }}
                    style={{
                      display: "flex", alignItems: "center", gap: 8, width: "100%",
                      padding: "7px 12px", border: "none", borderRadius: 8, cursor: "pointer", textAlign: "left",
                      backgroundColor: "transparent", fontFamily: "inherit",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.backgroundColor = BG)}
                    onMouseLeave={e => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    <span style={{ fontSize: 14, width: 20, textAlign: "center" }}><Icon name="lock" size={14} /></span>
                    <span style={{ fontSize: 12, color: MUTED }}>{t("business_plan_required")}</span>
                  </button>
                )}
              </div>

              {/* ── Links ── */}
              <div style={{ borderTop: `1px solid ${BORDER}`, margin: "4px 0", padding: "4px 4px 0" }}>
                {[
                  { label: t("shell_my_profile"),        path: "/app/perfil",   emoji: "👤" },
                  { label: t("shell_my_companies"),      path: "/app/minhas-empresas", emoji: "🏢" },
                  { label: t("shell_settings"),          path: "/minha-conta",  emoji: "⚙️" },
                  { label: t("shell_plans_subscriptions"), path: "/assinar", emoji: "💎" },
                ].map(({ label, path, emoji }) => (
                  <button
                    key={path}
                    onClick={() => { setUserMenuOpen(false); setLocation(path); }}
                    style={{
                      display: "flex", alignItems: "center", gap: 10, width: "100%",
                      padding: "9px 12px", border: "none", borderRadius: 8, cursor: "pointer",
                      fontSize: 13, color: NAVY, textAlign: "left", fontFamily: "inherit",
                      backgroundColor: "transparent",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.backgroundColor = BG)}
                    onMouseLeave={e => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    <span style={{ fontSize: 15, width: 20, textAlign: "center" }}>{emoji}</span>
                    {label}
                  </button>
                ))}
              </div>

              {/* ── Language selector ── */}
              <div style={{ borderTop: `1px solid ${BORDER}`, padding: "8px 12px 6px" }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: MUTED, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 6 }}>
                  <Icon name="globe" size={16} style={{ marginRight: 6 }} />{t("account_lang_title")}
                </div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {LANGUAGES.map(lang => {
                    const isActive = i18nHook.language === lang.code || i18nHook.language.startsWith(lang.code + "-");
                    return (
                      <button
                        key={lang.code}
                        onClick={async () => {
                          await i18n.changeLanguage(lang.code);
                          localStorage.setItem("ibhub_lang", lang.code);
                          if (userId || profile?.user_id) {
                            let result: any = userId
                              ? await supabase.from("profiles").update({ lang: lang.code }).eq("id", userId).select("id")
                              : { data: [], error: null };
                            if (!result.error && !(result.data?.length)) {
                              result = await supabase.from("profiles").update({ lang: lang.code })
                                .eq("user_id", profile?.user_id).select("id");
                            }
                            if (result.error || !result.data?.length) {
                              console.warn("Failed to persist language preference", result.error);
                            }
                          }
                        }}
                        style={{
                          display: "flex", alignItems: "center", gap: 3,
                          padding: "4px 8px", border: "none", borderRadius: 6, cursor: "pointer",
                          fontSize: 12, fontWeight: isActive ? 800 : 500,
                          color: isActive ? GOLD : NAVY,
                          backgroundColor: isActive ? `${GOLD}18` : "transparent",
                          fontFamily: "inherit",
                          outline: isActive ? `1.5px solid ${GOLD}` : "none",
                        }}
                        title={lang.code.toUpperCase()}
                      >
                        <span style={{ fontSize: 14 }}>{lang.flag}</span>
                        {lang.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ── Sair ── */}
              <div style={{ borderTop: `1px solid ${BORDER}`, padding: "4px 4px 4px" }}>
                <button
                  onClick={() => { setUserMenuOpen(false); handleSignOut(); }}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, width: "100%",
                    padding: "9px 12px", border: "none", borderRadius: 8, cursor: "pointer",
                    fontSize: 13, color: "#e53e3e", textAlign: "left", fontFamily: "inherit",
                    backgroundColor: "transparent",
                  }}
                  onMouseEnter={e => (e.currentTarget.style.backgroundColor = "#fff5f5")}
                  onMouseLeave={e => (e.currentTarget.style.backgroundColor = "transparent")}
                >
                  <span style={{ fontSize: 15, width: 20, textAlign: "center" }}>🚪</span>
                  {t("shell_sign_out")}
                </button>
              </div>
            </div>
          )}
        </div>
        </div>{/* end inner header container */}
      </header>

      {/* ── Body ───────────────────────────── */}
      <div style={{ display: "flex", maxWidth: 1180, margin: "0 auto", padding: isMobile ? "12px 0 0" : "20px 16px", gap: 20, alignItems: "flex-start" }}>

        {/* ── Sidebar ──────────────────────── */}
        {!isMobile && (
        <aside style={{ width: 250, flexShrink: 0, position: "sticky", top: 76, maxHeight: "calc(100vh - 96px)", overflowY: "auto" }}>

          {/* ── Company mode banner ── */}
          {activeCompany && (
            <div style={{ backgroundColor: `${GOLD}15`, border: `1px solid ${GOLD}40`, borderRadius: 12, padding: "10px 14px", marginBottom: 12, display: "flex", alignItems: "center", gap: 10 }}>
              <Avatar src={activeCompany.avatar_url} name={activeCompany.name} size={36} bg={GOLD} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: 0.4, textTransform: "uppercase", marginBottom: 1 }}>{t("company_mode")}</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{activeCompany.name}</div>
              </div>
              <button onClick={() => setActiveCompany(null)} title={t("return_to_personal")} style={{ background: "none", border: `1px solid ${GOLD}60`, borderRadius: 6, padding: "3px 7px", fontSize: 11, color: GOLD, cursor: "pointer", flexShrink: 0, fontFamily: "inherit" }}>{t("exit_company_mode")}</button>
            </div>
          )}

          {/* Profile card */}
          <div style={{ backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, overflow: "hidden", marginBottom: 12 }}>
            <div style={{ height: 56, background: activeCompany ? `linear-gradient(135deg, ${GOLD}30 0%, ${GOLD}10 100%)` : "linear-gradient(135deg, #e8e0d0 0%, #d4c9a8 100%)" }} />
            <div style={{ padding: "0 16px 16px", marginTop: -22 }}>
              <div style={{ marginBottom: 8, cursor: "pointer" }} onClick={() => activeCompany ? setLocation(`/app/empresa/${activeCompany.id}`) : setLocation("/app/perfil")}>
                <Avatar src={activeAvatar} name={activeName} size={44} bg={activeCompany ? GOLD : "#722f37"} />
              </div>
              <div onClick={() => activeCompany ? setLocation(`/app/empresa/${activeCompany.id}`) : setLocation("/app/perfil")} style={{ fontSize: 14, fontWeight: 800, color: NAVY, marginBottom: 1, cursor: "pointer" }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.textDecoration = "underline"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.textDecoration = "none"; }}>
                {activeName}
              </div>
              {username && !activeCompany && <div style={{ fontSize: 12, color: MUTED, marginBottom: 10 }}>{username}</div>}
              {activeCompany && <div style={{ fontSize: 12, color: GOLD, fontWeight: 600, marginBottom: 10 }}>{t("shell_business_page_label")}</div>}

              {/* Stats */}
              {!activeCompany && (
                <div style={{ display: "flex", borderTop: `1px solid ${BORDER}`, paddingTop: 10, gap: 0 }}>
                  {[
                    { label: t("connections"), value: stats.connections, onClick: openConnections },
                    { label: t("followers"), value: stats.followers, onClick: openFollowers },
                    { label: t("following"), value: stats.following, onClick: openFollowing },
                  ].map((s, i) => (
                    <div key={s.label} onClick={s.onClick} style={{ flex: 1, textAlign: "center", borderRight: i < 2 ? `1px solid ${BORDER}` : "none", cursor: "pointer", padding: "4px 0", borderRadius: 6, transition: "background 0.15s" }}
                      onMouseEnter={e => (e.currentTarget.style.background = `${GOLD}15`)}
                      onMouseLeave={e => (e.currentTarget.style.background = "none")}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: GOLD }}>{s.value}</div>
                      <div style={{ fontSize: 9, color: MUTED, marginTop: 1 }}>{s.label}</div>
                    </div>
                  ))}
                </div>
              )}
              {activeCompany && (
                <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 10 }}>
                  <button onClick={() => setLocation(`/app/empresa/${activeCompany.id}`)} style={{ width: "100%", padding: "7px 0", border: `1px solid ${GOLD}60`, borderRadius: 8, fontSize: 12, fontWeight: 700, color: GOLD, background: `${GOLD}10`, cursor: "pointer", fontFamily: "inherit" }}>
                    {t("shell_view_company_profile")}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Nav + Criar publicação */}
          {(() => {
            const navBg: Record<string, string> = {
              "/app":               "#c9a84c20",
              "/app/mercado":       "#26a69a20",
              "/app/mercado-ia":    "#c9a84c20",
              "/app/oportunidades": "#4a90d920",
              "/app/mensagens":     "#7c4dff20",
              "/app/grupos":        "#00bcd420",
              "/app/vinhos":        "#72293720",
              "/app/notificacoes":  "#e67e2220",
            };
            return (
              <div style={{ backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, overflow: "hidden", marginBottom: 10 }}>
                <div style={{ padding: "10px 14px 2px" }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: GOLD, letterSpacing: 0.8, textTransform: "uppercase" }}>
                    {activeCompany ? t("shell_nav_section_company") : t("shell_nav_section_browse")}
                  </span>
                </div>
                <div style={{ padding: "2px 0 4px" }}>
                  {currentNavItems.map((item) => {
                    const active = isActive(location, item.path);
                    const iconBg = navBg[item.path] ?? "#c9a84c20";
                    const showMarketDot = item.path === "/app/mercado" && hasNewMarketPost && !active;
                    const showChatBadgeSidebar = item.path === "/app/mensagens" && chatUnreadTotal > 0 && !active;
                    return (
                      <button key={item.path} onClick={() => setLocation(item.path)} style={{
                        display: "flex", alignItems: "center", gap: 10,
                        width: "100%", padding: "6px 14px",
                        background: active ? `${GOLD}10` : "none",
                        border: "none", cursor: "pointer", textAlign: "left",
                        transition: "background 0.12s",
                      }}
                        onMouseEnter={e => { if (!active) e.currentTarget.style.background = BG; }}
                        onMouseLeave={e => { if (!active) e.currentTarget.style.background = "none"; }}
                      >
                        <div style={{
                          width: 30, height: 30, borderRadius: 8, flexShrink: 0,
                          display: "flex", alignItems: "center", justifyContent: "center",
                          backgroundColor: active ? `${GOLD}25` : iconBg,
                          color: active ? GOLD : NAVY,
                          transition: "background 0.12s",
                          position: "relative",
                        }}>
                          <EmojiIcon emoji={item.icon} size={16} />
                          {showMarketDot && (
                            <div style={{ position: "absolute", top: 2, right: 2, width: 7, height: 7, borderRadius: "50%", backgroundColor: "#dc2626", border: "1.5px solid #fff" }} />
                          )}
                          {showChatBadgeSidebar && (
                            <span style={{
                              position: "absolute", top: -4, right: -6,
                              backgroundColor: "#e74c3c", color: WHITE,
                              borderRadius: 10, minWidth: 16, height: 16,
                              fontSize: 10, fontWeight: 800,
                              display: "flex", alignItems: "center", justifyContent: "center",
                              border: `1.5px solid ${WHITE}`, lineHeight: 1,
                              padding: chatUnreadTotal > 9 ? "0 3px" : "0",
                            }}>
                              {chatUnreadTotal > 9 ? "9+" : chatUnreadTotal}
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: 13, fontWeight: active ? 700 : 500, color: active ? GOLD : NAVY, flex: 1, lineHeight: 1.2 }}>
                          {item.label}
                        </span>
                        {active && <div style={{ width: 5, height: 5, borderRadius: "50%", backgroundColor: GOLD, flexShrink: 0 }} />}
                      </button>
                    );
                  })}
                </div>
                <div style={{ padding: "4px 10px 10px" }}>
                  <button onClick={() => setShowCreateModal(true)} style={{
                    width: "100%", padding: "10px 0", backgroundColor: GOLD, color: NAVY,
                    fontWeight: 800, fontSize: 13, border: "none", borderRadius: 9, cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                    transition: "opacity 0.15s",
                  }}
                    onMouseEnter={e => (e.currentTarget.style.opacity = "0.88")}
                    onMouseLeave={e => (e.currentTarget.style.opacity = "1")}
                  >
                    <span style={{ fontSize: 16, fontWeight: 900 }}>+</span>
                    {activeCompany ? t("posting_as_company") : t("create_post")}
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Bottom links - only in personal mode */}
          {!activeCompany && (
            <div style={{ backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, overflow: "hidden" }}>
              {([
                {
                  section: t("shell_section_discover"),
                  color: "#4a90d9",
                  items: [
                    { label: t("shell_saved_items"),    icon: I.save,     path: "/app/salvos",        iconBg: "#4a90d920" },
                    { label: t("shell_search_people"),  icon: I.search,   path: "/app/busca",          iconBg: "#7c4dff20" },
                    { label: t("connections"),          icon: I.group,    path: "/app/conexoes",       iconBg: "#26a69a20" },
                  ],
                },
                {
                  section: t("shell_section_activity"),
                  color: "#e67e22",
                  items: [
                    { label: t("shell_analytics"),      icon: I.market,   path: "/app/analytics",    iconBg: "#e67e2220" },
                    { label: t("shell_referrals"),      icon: I.gift,     path: "/app/indicacoes",   iconBg: "#e91e6320" },
                    ...(isRepresentative ? [{ label: t("shell_my_panel"), icon: I.award, path: "/app/meu-painel-representante", iconBg: "#c9a84c20" }] : []),
                    { label: t("shell_my_events"),      icon: I.calendar, path: "/app/meus-eventos", iconBg: "#00bcd420" },
                    { label: t("shell_certifications"), icon: I.award,    path: "/app/certificacoes",iconBg: "#c9a84c20" },
                  ],
                },
                {
                  section: t("shell_section_account"),
                  color: MUTED,
                  items: [
                    {
                      label: companyPages.length > 0 ? t("shell_my_companies_count", { count: companyPages.length }) : t("shell_my_companies"),
                      icon: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/><rect x="9" y="2" width="6" height="6" rx="1"/></svg>,
                      path: "/app/minhas-empresas",
                      iconBg: `${GOLD}20`,
                    },
                    { label: t("shell_blocked_users"),  icon: I.block,    path: "/app/bloqueados",     iconBg: "#e53e3e20" },
                    { label: t("shell_settings"),       icon: I.settings, path: "/app/configuracoes",  iconBg: `${NAVY}10`  },
                  ],
                },
              ] as { section: string; color: string; items: { label: string; icon: React.ReactNode; path: string; iconBg: string }[] }[]).map(({ section, color, items }, sIdx) => (
                <div key={section}>
                  {sIdx > 0 && <div style={{ height: 1, backgroundColor: BORDER, margin: "0 14px" }} />}
                  <div style={{ padding: "10px 14px 2px", display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color, letterSpacing: 0.8, textTransform: "uppercase" }}>{section}</span>
                  </div>
                  <div style={{ padding: "2px 0 6px" }}>
                    {items.map(({ label, icon, path, iconBg }) => {
                      const active = isActive(location, path);
                      return (
                        <button
                          key={label}
                          onClick={() => setLocation(path)}
                          style={{
                            display: "flex", alignItems: "center", gap: 10,
                            width: "100%", padding: "6px 14px",
                            background: active ? `${GOLD}10` : "none",
                            border: "none", cursor: "pointer", textAlign: "left",
                            transition: "background 0.12s",
                          }}
                          onMouseEnter={e => { if (!active) e.currentTarget.style.background = BG; }}
                          onMouseLeave={e => { if (!active) e.currentTarget.style.background = "none"; }}
                        >
                          <div style={{
                            width: 30, height: 30, borderRadius: 8, flexShrink: 0,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            backgroundColor: active ? `${GOLD}25` : iconBg,
                            color: active ? GOLD : NAVY,
                            transition: "background 0.12s",
                          }}>
                            <EmojiIcon emoji={icon} size={16} />
                          </div>
                          <span style={{
                            fontSize: 13, fontWeight: active ? 700 : 500,
                            color: active ? GOLD : NAVY, flex: 1, lineHeight: 1.2,
                          }}>
                            {label}
                          </span>
                          {active && <div style={{ width: 5, height: 5, borderRadius: "50%", backgroundColor: GOLD, flexShrink: 0 }} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
        )}

        {/* ── Main ─────────────────────────── */}
        <main style={{ flex: 1, minWidth: 0, padding: isMobile ? "0 0 70px" : undefined }}>{children}</main>
      </div>

      {/* ── Mini Chat Floating Widget (LinkedIn-style, desktop only, hidden on /app/mensagens) ── */}
      {!isMobile && !location.startsWith("/app/mensagens") && !location.startsWith("/app/mercado-ia") && (
        <MiniChatPanel
          convs={miniChatConvs}
          pulseConvId={miniChatPulseId}
          totalUnread={chatUnreadTotal}
          onConversationClick={id => setLocation(`/app/mensagens?conv=${id}`)}
          onViewAll={() => setLocation("/app/mensagens")}
        />
      )}

      {/* ── Mobile Bottom Tab Bar ─────────── */}
      {isMobile && (
        <nav style={{
          position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 300,
          height: 62, backgroundColor: WHITE, borderTop: `1px solid ${BORDER}`,
          display: "flex", alignItems: "stretch",
          boxShadow: "0 -2px 12px rgba(0,0,0,0.06)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}>
          {(activeCompany ? [
            { path: "/app",               label: t("company_nav_home"),    icon: I.home },
            { path: "/app/mensagens",     label: t("company_nav_chat"),    icon: I.msg },
            { path: "/app/oportunidades", label: t("nav_opportunities"),   icon: I.brief },
            { path: `/app/empresa/${activeCompany.id}`, label: t("company_nav_profile"), icon: I.company },
          ] : [
            { path: "/app",               label: t("company_nav_home"), icon: I.home },
            { path: "/app/mercado",       label: t("nav_market"),       icon: I.market },
            { path: "/app/mercado-ia",    label: t("shell_tab_ia"),     icon: I.ia },
            { path: "/app/mensagens",     label: t("company_nav_chat"), icon: I.msg },
            { path: "/app/perfil",        label: t("personal_profile"), icon: I.company },
          ]).map(item => {
            const active = isActive(location, item.path);
            const showMarketDot = item.path === "/app/mercado" && hasNewMarketPost && !active;
            const showChatBadge = item.path === "/app/mensagens" && chatUnreadTotal > 0 && !active;
            return (
              <button
                key={item.path}
                onClick={() => setLocation(item.path)}
                style={{
                  flex: 1, display: "flex", flexDirection: "column", alignItems: "center",
                  justifyContent: "center", gap: 3, paddingTop: 6,
                  background: "none", border: "none", cursor: "pointer",
                  color: active ? GOLD : "#9ca3af",
                  fontSize: 10, fontWeight: 600,
                  transition: "color 0.15s",
                  position: "relative",
                }}
              >
                <span style={{ display: "flex", color: active ? GOLD : "#9ca3af", transition: "color 0.15s", position: "relative" }}>
                  <EmojiIcon emoji={item.icon} size={16} />
                  {showMarketDot && (
                    <span style={{ position: "absolute", top: -2, right: -3, width: 7, height: 7, borderRadius: "50%", backgroundColor: "#dc2626", border: "1.5px solid #fff" }} />
                  )}
                  {showChatBadge && (
                    <span style={{
                      position: "absolute", top: -4, right: -6,
                      backgroundColor: "#e74c3c", color: WHITE,
                      borderRadius: 10, minWidth: 16, height: 16,
                      fontSize: 10, fontWeight: 800,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      border: `1.5px solid ${WHITE}`, lineHeight: 1,
                      padding: chatUnreadTotal > 9 ? "0 3px" : "0",
                    }}>
                      {chatUnreadTotal > 9 ? "9+" : chatUnreadTotal}
                    </span>
                  )}
                </span>
                {item.label}
              </button>
            );
          })}
        </nav>
      )}

      {/* Global CreatePost Modal */}
      {showCreateModal && profile && (
        <CreatePostModal
          profile={profile}
          userId={userId}
          companyPageId={activeCompany?.id ?? null}
          companyName={activeCompany?.name ?? null}
          companyAvatar={activeCompany?.avatar_url ?? null}
          onClose={() => setShowCreateModal(false)}
          onCreated={handlePostCreated}
        />
      )}

      {/* People List Modal */}
      {peopleModal && (
        <div style={{ position: "fixed", inset: 0, zIndex: 500, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center" }} onClick={() => { setPeopleModal(null); setPeopleSearch(""); }}>
          <div style={{ background: WHITE, borderRadius: 16, padding: 24, minWidth: 340, maxWidth: 440, maxHeight: "70vh", overflow: "hidden", display: "flex", flexDirection: "column" }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <span style={{ fontSize: 16, fontWeight: 700, color: NAVY }}>{peopleModal.title}</span>
              <button onClick={() => { setPeopleModal(null); setPeopleSearch(""); }} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, fontSize: 20 }}>×</button>
            </div>
            <input aria-label={t("search_placeholder")}
              value={peopleSearch}
              onChange={e => setPeopleSearch(e.target.value)}
              placeholder={t("search_placeholder")}
              style={{ border: `1px solid ${BORDER}`, borderRadius: 8, padding: "8px 12px", fontSize: 13, color: NAVY, outline: "none", marginBottom: 12 }}
            />
            {peopleModal.list.filter(p => !peopleSearch.trim() || p.full_name?.toLowerCase().includes(peopleSearch.toLowerCase())).length === 0 ? (
              <div style={{ textAlign: "center", color: MUTED, fontSize: 14, padding: "24px 0" }}>{t("no_people_found")}</div>
            ) : (
              <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                {peopleModal.list.filter(p => !peopleSearch.trim() || p.full_name?.toLowerCase().includes(peopleSearch.toLowerCase())).map(p => (
                  <div
                    key={p.id}
                    onClick={() => { setPeopleModal(null); setPeopleSearch(""); setLocation(p.id === userId ? "/app/perfil" : `/app/usuario/${p.id}`); }}
                    style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 10px", borderRadius: 10, cursor: "pointer", transition: "background 0.12s" }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = `${GOLD}12`; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "transparent"; }}
                  >
                    <Avatar src={p.avatar_url} name={p.full_name} size={40} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.full_name}</div>
                      {p.headline && <div style={{ fontSize: 12, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.headline}</div>}
                    </div>
                    <svg width="14" height="14" fill="none" stroke={MUTED} strokeWidth="2" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Click-away overlay */}
      {userMenuOpen && (
        <div style={{ position: "fixed", inset: 0, zIndex: 199 }} onClick={() => setUserMenuOpen(false)} />
      )}

      {/* In-app toast for new messages */}
      {chatToast && (
        <div
          onClick={() => { setLocation(`/app/mensagens?conv=${chatToast.convId}`); setChatToast(null); }}
          style={{
            position: "fixed",
            bottom: isMobile ? 80 : 24,
            right: isMobile ? 12 : 24,
            left: isMobile ? 12 : "auto",
            zIndex: 9999,
            backgroundColor: NAVY,
            borderRadius: 14,
            padding: "12px 14px",
            display: "flex",
            alignItems: "center",
            gap: 10,
            cursor: "pointer",
            boxShadow: "0 6px 28px rgba(0,0,0,0.28)",
            maxWidth: 340,
          }}
        >
          {chatToast.senderAvatar
            ? <img src={chatToast.senderAvatar} style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} alt="" />
            : <div style={{ width: 40, height: 40, borderRadius: "50%", backgroundColor: GOLD, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 800, color: NAVY, flexShrink: 0 }}>
                {chatToast.senderName[0]?.toUpperCase() ?? "?"}
              </div>
          }
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: WHITE, marginBottom: 2 }}><Icon name="message" size={16} style={{ marginRight: 6 }} />{chatToast.senderName}</div>
            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.7)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{chatToast.preview}</div>
          </div>
          <button
            onClick={e => { e.stopPropagation(); setChatToast(null); if (chatToastTimerRef.current) clearTimeout(chatToastTimerRef.current); }}
            style={{ background: "none", border: "none", cursor: "pointer", color: "rgba(255,255,255,0.4)", fontSize: 20, lineHeight: 1, padding: "0 0 0 4px", flexShrink: 0 }}
          >×</button>
        </div>
      )}
    </div>
  );
}
