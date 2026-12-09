import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { AppShell } from "@/components/layout/AppShell";
import ImageLightbox from "@/components/ImageLightbox";
import {
  Post,
  ReactionType,
  fetchSavedPosts,
  toggleLikePost,
  toggleBookmarkPost,
  changeReactionPost,
} from "@/services/api";
import { Icon } from "@/components/ui/Icon";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const WHITE  = "#ffffff";
const BG     = "#f5f5f0";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return "agora";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

function Avatar({ src, name, size = 40 }: { src?: string | null; name: string; size?: number }) {
  if (src) return <img src={src} alt={name} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />;
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", backgroundColor: "#722f37", display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.38, fontWeight: 800, color: WHITE, flexShrink: 0 }}>
      {(name?.[0] ?? "U").toUpperCase()}
    </div>
  );
}

const REACTIONS: { type: ReactionType; emoji: string; labelKey: string; color: string }[] = [
  { type: "curtir",   emoji: "👍", labelKey: "saved_reaction_like",     color: "#1a56db" },
  { type: "saude",    emoji: "🍷", labelKey: "saved_reaction_saude",    color: "#c9a84c" },
  { type: "destaque", emoji: "⭐", labelKey: "saved_reaction_destaque", color: "#f59e0b" },
  { type: "incrivel", emoji: "🔥", labelKey: "saved_reaction_incrivel", color: "#ef4444" },
];
const reactionEmoji = (r?: ReactionType | null) => r ? (REACTIONS.find(x => x.type === r)?.emoji ?? "👍") : "";
const reactionColor = (r?: ReactionType | null) => r ? (REACTIONS.find(x => x.type === r)?.color ?? MUTED) : MUTED;

function BookmarkFilledIcon() {
  return (
    <svg width="18" height="18" fill={GOLD} stroke={GOLD} strokeWidth="2" viewBox="0 0 24 24">
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
    </svg>
  );
}

function SavedPostCard({ post, onRemove, onLike, currentUserId, onImageClick }: {
  post: Post;
  onRemove: (id: string) => void;
  onLike: (id: string, isLiked: boolean, reaction: ReactionType) => void;
  currentUserId: string;
  onImageClick?: (images: string[], index: number) => void;
}) {
  const { t } = useTranslation();
  const reactionLabel = (r?: ReactionType | null) => {
    const key = r ? (REACTIONS.find(x => x.type === r)?.labelKey ?? "saved_reaction_like") : "saved_reaction_like";
    return t(key);
  };
  const [, setLocation] = useLocation();
  const [expanded, setExpanded] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const content = post.content ?? "";
  const isLong = content.length > 280;
  const displayContent = isLong && !expanded ? content.slice(0, 280).trimEnd() + "…" : content;
  const companyPage = post.company_page ?? null;
  const authorName = companyPage ? companyPage.name : (post.author?.full_name ?? t("saved_user_fallback"));
  const authorAvatar = companyPage ? companyPage.avatar_url : post.author?.avatar_url;
  const goToAuthor = () => {
    if (companyPage) { setLocation(`/app/empresa/${companyPage.id}`); return; }
    if (post.author?.id && post.author.id !== currentUserId) setLocation(`/app/usuario/${post.author.id}`);
    else if (post.author?.id === currentUserId) setLocation("/app/perfil");
  };

  const startPicker = () => { timer.current = setTimeout(() => setShowPicker(true), 350); };
  const cancelPicker = () => { if (timer.current) clearTimeout(timer.current); };
  const hidePicker = () => { cancelPicker(); setShowPicker(false); };
  const handleReact = (r: ReactionType) => { hidePicker(); onLike(post.id, !!post.is_liked, r); };

  return (
    <div style={{ backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, marginBottom: 14, overflow: "visible", position: "relative" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "14px 16px 10px" }}>
        <div onClick={goToAuthor} style={{ cursor: "pointer" }}>
          <Avatar src={authorAvatar} name={authorName} size={42} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span onClick={goToAuthor} style={{ fontSize: 14, fontWeight: 800, color: NAVY, cursor: "pointer", display: "inline-block" }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.textDecoration = "underline"; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.textDecoration = "none"; }}>
            {authorName}
          </span>
          {!companyPage && post.author?.headline && <div style={{ fontSize: 12, color: MUTED, marginTop: 1 }}>{post.author.headline}</div>}
          <div style={{ fontSize: 11, color: "#b0b7c3", marginTop: 2 }}>{timeAgo(post.created_at)}</div>
        </div>
        <button onClick={() => onRemove(post.id)} title={t("saved_remove")} style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}>
          <BookmarkFilledIcon />
        </button>
      </div>

      {/* Content */}
      <div style={{ padding: "0 16px 12px", fontSize: 14, color: NAVY, lineHeight: 1.65, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
        {displayContent}
        {isLong && (
          <button onClick={() => setExpanded(!expanded)} style={{ background: "none", border: "none", color: GOLD, fontSize: 13, fontWeight: 700, cursor: "pointer", padding: 0, marginLeft: 4 }}>
            {expanded ? t("saved_see_less") : t("saved_see_more")}
          </button>
        )}
      </div>

      {/* Hashtags */}
      {post.hashtags && post.hashtags.length > 0 && (
        <div style={{ padding: "0 16px 10px", display: "flex", flexWrap: "wrap", gap: 6 }}>
          {post.hashtags.slice(0, 5).map(tag => (
            <span key={tag} style={{ fontSize: 12, color: "#1a56db", fontWeight: 600 }}>#{tag}</span>
          ))}
        </div>
      )}

      {/* Images */}
      {(() => {
        const imgs = post.image_urls && post.image_urls.length > 0 ? post.image_urls : (post.image_url ? [post.image_url] : []);
        if (imgs.length === 0) return null;
        return (
          <div style={{ display: "flex", gap: 2, flexWrap: imgs.length > 2 ? "wrap" : "nowrap" }}>
            {imgs.slice(0, 4).map((img, i) => (
              <img key={i} src={img} alt=""
                onClick={onImageClick ? () => onImageClick(imgs, i) : undefined}
                style={{ flex: 1, minWidth: 0, width: imgs.length === 1 ? "100%" : undefined, maxHeight: imgs.length === 1 ? 400 : 190, objectFit: "cover", display: "block", cursor: onImageClick ? "zoom-in" : "default" }} />
            ))}
          </div>
        );
      })()}

      {/* Stats */}
      {(post.likes_count > 0 || post.comments_count > 0) && (
        <div style={{ display: "flex", gap: 12, padding: "8px 16px", fontSize: 12, color: MUTED, borderTop: `1px solid ${BORDER}` }}>
          {post.likes_count > 0 && <span><Icon name="like" size={16} style={{ marginRight: 6 }} />{post.likes_count}</span>}
          {post.comments_count > 0 && <span style={{ marginLeft: "auto" }}>{post.comments_count} {t("itens_salvos_comments")}</span>}
        </div>
      )}

      {/* Actions */}
      <div style={{ display: "flex", borderTop: `1px solid ${BORDER}`, overflow: "visible", position: "relative" }}>
        <div style={{ position: "relative", flex: 1 }} onMouseLeave={hidePicker}>
          {showPicker && (
            <div style={{ position: "absolute", bottom: "calc(100% + 6px)", left: 4, background: WHITE, border: `1px solid ${BORDER}`, borderRadius: 32, boxShadow: "0 4px 20px rgba(0,0,0,0.14)", display: "flex", gap: 2, padding: "6px 8px", zIndex: 300 }}>
              {REACTIONS.map(r => (
                <button key={r.type} onClick={() => handleReact(r.type)} title={t(r.labelKey)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 22, padding: "2px 4px", borderRadius: 8, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = "scale(1.35)"; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = "scale(1)"; }}>
                  <span>{r.emoji}</span>
                  <span style={{ fontSize: 9, color: r.color, fontWeight: 700 }}>{t(r.labelKey)}</span>
                </button>
              ))}
            </div>
          )}
          <button onMouseEnter={startPicker} onMouseLeave={cancelPicker} onClick={() => handleReact(post.reaction_type ?? "curtir")}
            style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 5, background: "none", border: "none", cursor: "pointer", padding: "10px 8px", fontSize: 13, fontWeight: 600, color: post.is_liked ? reactionColor(post.reaction_type) : MUTED }}>
            {post.is_liked ? <span style={{ fontSize: 15 }}>{reactionEmoji(post.reaction_type)}</span> : <span style={{ fontSize: 15 }}><Icon name="like" size={15} /></span>}
            <span>{reactionLabel(post.reaction_type ?? (post.is_liked ? "curtir" : null))}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ItensSalvosPage() {
  const { t } = useTranslation();
  const { profile, user } = useAuth();
  const [, setLocation] = useLocation();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);

  const userId = profile?.id ?? user?.id ?? "";

  useEffect(() => {
    if (!userId) { setLoading(false); return; }
    fetchSavedPosts(userId).then(data => {
      setPosts(data);
      setLoading(false);
    });
  }, [userId]);

  const handleRemove = useCallback(async (postId: string) => {
    setPosts(prev => prev.filter(p => p.id !== postId));
    await toggleBookmarkPost(postId, userId, true);
  }, [userId]);

  const handleLike = useCallback(async (postId: string, isLiked: boolean, reaction: ReactionType = "curtir") => {
    if (!userId) return;
    if (isLiked) {
      const currentPost = posts.find(p => p.id === postId);
      if (currentPost?.reaction_type === reaction) {
        setPosts(prev => prev.map(p => p.id === postId ? { ...p, is_liked: false, reaction_type: null, likes_count: Math.max(0, p.likes_count - 1) } : p));
        await toggleLikePost(postId, userId, true);
      } else {
        setPosts(prev => prev.map(p => p.id === postId ? { ...p, reaction_type: reaction } : p));
        await changeReactionPost(postId, userId, reaction);
      }
    } else {
      setPosts(prev => prev.map(p => p.id === postId ? { ...p, is_liked: true, reaction_type: reaction, likes_count: p.likes_count + 1 } : p));
      await toggleLikePost(postId, userId, false, reaction);
    }
  }, [userId, posts]);

  return (
    <AppShell>
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
          <button onClick={() => setLocation("/app")} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, fontSize: 20, padding: 0, lineHeight: 1 }}>←</button>
          <h1 style={{ fontSize: 20, fontWeight: 900, color: NAVY, margin: 0 }}>{t("saved_title")}</h1>
        </div>
        <p style={{ fontSize: 13, color: MUTED, margin: 0, marginLeft: 36 }}>{t("itens_salvos_subtitle")}</p>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: MUTED }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}><Icon name="bookmark" size={32} /></div>
          {t("itens_salvos_loading")}
        </div>
      ) : posts.length === 0 ? (
        <div style={{ backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: "48px 24px", textAlign: "center" }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}><Icon name="bookmark" size={48} /></div>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: NAVY, marginBottom: 8 }}>{t("saved_empty")}</h2>
          <p style={{ fontSize: 14, color: MUTED, marginBottom: 20 }}>{t("itens_salvos_empty_sub")}</p>
          <button onClick={() => setLocation("/app")} style={{ padding: "10px 24px", backgroundColor: GOLD, color: WHITE, border: "none", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
            {t("itens_salvos_explore")}
          </button>
        </div>
      ) : (
        <div>
          <div style={{ fontSize: 13, color: MUTED, marginBottom: 14 }}>{posts.length} {t("itens_salvos_count")}</div>
          {posts.map(post => (
            <SavedPostCard key={post.id} post={post} onRemove={handleRemove} onLike={handleLike} currentUserId={userId} onImageClick={(images, index) => setLightbox({ images, index })} />
          ))}
        </div>
      )}

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          initialIndex={lightbox.index}
          onClose={() => setLightbox(null)}
        />
      )}
    </AppShell>
  );
}
