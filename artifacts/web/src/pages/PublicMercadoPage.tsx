import { useTranslation } from "react-i18next";
import React, { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { Icon } from "@/components/ui/Icon";

const GOLD  = "#c9a84c";
const NAVY  = "#0d1b2a";
const WHITE = "#ffffff";
const BG    = "#f5f0e8";

interface PreviewPost {
  id: string;
  content: string;
  image_url?: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string;
  author: {
    full_name: string;
    avatar_url?: string | null;
    headline: string;
  };
}

function Avatar({ src, name, size = 40 }: { src?: string | null; name: string; size?: number }) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", border: `2px solid ${GOLD}`, flexShrink: 0 }}
      />
    );
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%",
      background: NAVY, display: "flex", alignItems: "center",
      justifyContent: "center", fontSize: size * 0.42, fontWeight: 800,
      color: GOLD, border: `2px solid ${GOLD}`, flexShrink: 0,
    }}>
      {(name?.[0] ?? "I").toUpperCase()}
    </div>
  );
}

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
  } catch { return ""; }
}

function PostCard({ post, faded }: { post: PreviewPost; faded?: boolean }) {
  const { t } = useTranslation();
  const lines = post.content?.split("\n") ?? [];
  const preview = lines.slice(0, 5).join("\n");
  const truncated = lines.length > 5 || post.content.length > 320;
  const displayText = truncated ? preview.slice(0, 320) : preview;

  return (
    <div style={{
      background: WHITE, borderRadius: 16, overflow: "hidden",
      boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
      opacity: faded ? 0.55 : 1,
      pointerEvents: faded ? "none" : "auto",
    }}>
      {/* Author header */}
      <div style={{ padding: "14px 16px", display: "flex", gap: 10, alignItems: "center", borderBottom: "1px solid #f0ece4" }}>
        <Avatar src={post.author.avatar_url} name={post.author.full_name} size={40} />
        <div>
          <div style={{ fontWeight: 700, fontSize: 14, color: NAVY }}>{post.author.full_name}</div>
          <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 1 }}>{post.author.headline}</div>
          <div style={{ fontSize: 11, color: "#aaa", marginTop: 1 }}>{formatDate(post.created_at)}</div>
        </div>
      </div>

      {/* Content */}
      <div style={{ padding: "14px 16px" }}>
        <p style={{ fontSize: 14, color: NAVY, lineHeight: 1.65, margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
          {displayText}{truncated ? "…" : ""}
        </p>
      </div>

      {/* Image preview */}
      {post.image_url && (
        <div style={{ padding: "0 16px 14px" }}>
          <img
            src={post.image_url}
            alt=""
            style={{ width: "100%", maxHeight: 300, objectFit: "cover", borderRadius: 10, display: "block", background: "#f2f3f5" }}
          />
        </div>
      )}

      {/* Stats */}
      {(post.likes_count > 0 || post.comments_count > 0) && (
        <div style={{ padding: "10px 16px", borderTop: "1px solid #f0ece4", display: "flex", gap: 16 }}>
          {post.likes_count > 0 && (
            <span style={{ fontSize: 12, color: "#9ca3af" }}>
              🍷 {post.likes_count} {post.likes_count === 1 ? t("pub_mercado_reaction_one") : t("pub_mercado_reaction_many")}
            </span>
          )}
          {post.comments_count > 0 && (
            <span style={{ fontSize: 12, color: "#9ca3af" }}>
              <Icon name="message" size={16} style={{ marginRight: 6 }} />{post.comments_count} {post.comments_count === 1 ? t("pub_mercado_comment_one") : t("pub_mercado_comment_many")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function CadastroModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(13,27,42,0.75)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
      onClick={onClose}
    >
      <div
        style={{ background: WHITE, borderRadius: "20px 20px 0 0", padding: "32px 24px 40px", width: "100%", maxWidth: 480, boxShadow: "0 -8px 32px rgba(0,0,0,0.15)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: GOLD, letterSpacing: 2, textTransform: "uppercase", marginBottom: 10 }}>
            {t("pub_mercado_modal_badge")}
          </div>
          <h2 style={{ fontSize: 22, fontWeight: 800, color: NAVY, margin: "0 0 8px" }}>
            {t("pub_mercado_modal_title")}
          </h2>
          <p style={{ fontSize: 14, color: "#7a8494", margin: 0, lineHeight: 1.5 }}>
            {t("pub_mercado_modal_desc")}
          </p>
        </div>
        <button
          onClick={() => setLocation("/cadastro")}
          style={{ width: "100%", padding: "14px 20px", borderRadius: 12, background: GOLD, color: WHITE, fontWeight: 700, fontSize: 16, border: "none", cursor: "pointer", marginBottom: 10 }}
        >
          {t("pub_mercado_modal_create")}
        </button>
        <button
          onClick={() => {
            sessionStorage.setItem("redirect_after_login", "/app/mercado");
            setLocation("/login");
          }}
          style={{ width: "100%", padding: "14px 20px", borderRadius: 12, background: "transparent", color: NAVY, fontWeight: 600, fontSize: 15, border: "1.5px solid #ddd", cursor: "pointer", marginBottom: 14 }}
        >
          {t("pub_mercado_modal_have_account")}
        </button>
        <button onClick={onClose} style={{ width: "100%", background: "none", border: "none", color: "#7a8494", fontSize: 13, cursor: "pointer" }}>
          {t("pub_mercado_modal_continue")}
        </button>
      </div>
    </div>
  );
}

export default function PublicMercadoPage() {
  const { t } = useTranslation();
  const { session, loading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [posts, setPosts] = useState<PreviewPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  // If already logged in, go straight to the app
  useEffect(() => {
    if (authLoading) return;
    if (session) setLocation("/app/mercado");
  }, [authLoading, session, setLocation]);

  // Fetch preview posts
  useEffect(() => {
    const apiBase = (import.meta.env.VITE_API_URL as string | undefined)
      ?? `${window.location.origin}${import.meta.env.BASE_URL ?? "/"}api`;
    fetch(`${apiBase.replace(/\/+$/, "")}/market/preview`)
      .then(r => r.ok ? r.json() : { posts: [] })
      .then(json => setPosts(json.posts ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Show modal after 5 seconds
  useEffect(() => {
    if (authLoading || loading || session) return;
    const t = setTimeout(() => setShowModal(true), 5000);
    return () => clearTimeout(t);
  }, [authLoading, loading, session]);

  const visiblePosts  = posts.slice(0, 3);  // shown normally
  const fadedPost     = posts[3] ?? null;   // partially faded

  return (
    <>
      {showModal && <CadastroModal onClose={() => setShowModal(false)} />}

      <div style={{ minHeight: "100vh", background: BG, fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
        {/* Top bar */}
        <div style={{ background: NAVY, padding: "12px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, zIndex: 10 }}>
          <img
            src={`${import.meta.env.BASE_URL}logo-ibhub.png`}
            alt="ibhub"
            style={{ height: 34, objectFit: "contain", display: "block" }}
          />
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={() => {
                sessionStorage.setItem("redirect_after_login", "/app/mercado");
                setLocation("/login");
              }}
              style={{ padding: "7px 14px", borderRadius: 8, background: "transparent", color: WHITE, fontWeight: 600, fontSize: 13, border: "1px solid rgba(255,255,255,0.25)", cursor: "pointer" }}
            >
              {t("pub_mercado_login_btn")}
            </button>
            <button
              onClick={() => setLocation("/cadastro")}
              style={{ padding: "7px 14px", borderRadius: 8, background: GOLD, color: WHITE, fontWeight: 700, fontSize: 13, border: "none", cursor: "pointer" }}
            >
              {t("pub_mercado_register_btn")}
            </button>
          </div>
        </div>

        {/* Hero */}
        <div style={{ background: NAVY, padding: "32px 20px 36px", textAlign: "center" }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: GOLD, letterSpacing: 3, textTransform: "uppercase", marginBottom: 12 }}>
            Ideal.BI × ibhub
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: WHITE, margin: "0 0 10px", lineHeight: 1.25 }}>
            {t("pub_mercado_title")}
          </h1>
          <p style={{ fontSize: 14, color: "rgba(255,255,255,0.65)", margin: "0 auto", maxWidth: 340, lineHeight: 1.6 }}>
            {t("pub_mercado_sub")}
          </p>
        </div>

        {/* Feed preview */}
        <div style={{ maxWidth: 560, margin: "0 auto", padding: "24px 16px 0" }}>
          {loading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: "40px 0" }}>
              <div style={{ width: 32, height: 32, borderRadius: "50%", border: `3px solid rgba(201,168,76,0.2)`, borderTopColor: GOLD, animation: "spin 0.8s linear infinite" }} />
              <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {visiblePosts.map(post => (
                <PostCard key={post.id} post={post} />
              ))}

              {/* Faded last post + gradient overlay */}
              {fadedPost && (
                <div style={{ position: "relative" }}>
                  <PostCard post={fadedPost} faded />
                  <div style={{
                    position: "absolute", inset: 0,
                    background: `linear-gradient(to bottom, transparent 0%, ${BG} 70%)`,
                    borderRadius: 16,
                  }} />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky CTA at bottom */}
        <div style={{
          position: "sticky", bottom: 0, background: WHITE,
          borderTop: "1px solid #e5e7eb",
          padding: "16px 20px 24px",
          textAlign: "center",
          boxShadow: "0 -4px 20px rgba(0,0,0,0.08)",
        }}>
          <div style={{ fontSize: 13, color: "#7a8494", marginBottom: 12 }}>
            {t("pub_mercado_cta_desc")}
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", maxWidth: 400, margin: "0 auto" }}>
            <button
              onClick={() => setLocation("/cadastro")}
              style={{ flex: 1, padding: "13px 16px", borderRadius: 12, background: GOLD, color: WHITE, fontWeight: 700, fontSize: 15, border: "none", cursor: "pointer" }}
            >
              {t("pub_mercado_create_btn")}
            </button>
            <button
              onClick={() => {
                sessionStorage.setItem("redirect_after_login", "/app/mercado");
                setLocation("/login");
              }}
              style={{ flex: 1, padding: "13px 16px", borderRadius: 12, background: "transparent", color: NAVY, fontWeight: 600, fontSize: 15, border: "1.5px solid #ddd", cursor: "pointer" }}
            >
              {t("pub_mercado_login_btn")}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
