import React, { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent, type Editor, Extension } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import { TextStyle } from "@tiptap/extension-text-style";
import FontFamily from "@tiptap/extension-font-family";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const BORDER = "#e5e7eb";
const MUTED = "#8a93a2";
const WHITE = "#ffffff";

/* ─── Custom FontSize extension (built on top of TextStyle) ─────────────── */
const FontSize = Extension.create({
  name: "fontSize",
  addOptions() { return { types: ["textStyle"] }; },
  addGlobalAttributes() {
    return [{
      types: this.options.types,
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (el: HTMLElement) => el.style.fontSize || null,
          renderHTML: (attrs: Record<string, string | null>) =>
            attrs.fontSize ? { style: `font-size:${attrs.fontSize}` } : {},
        },
      },
    }];
  },
  addCommands() {
    return {
      setFontSize: (size: string) => ({ chain }: any) =>
        chain().setMark("textStyle", { fontSize: size }).run(),
      unsetFontSize: () => ({ chain }: any) =>
        chain().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run(),
    } as any;
  },
});

/* ─── Font options ──────────────────────────────────────────────────────── */
const FONT_SIZES = [
  { label: "Pequeno",      value: "13px" },
  { label: "Normal",       value: null   },
  { label: "Grande",       value: "18px" },
  { label: "Muito grande", value: "24px" },
];

const FONT_FAMILIES = [
  { label: "Padrão",   value: null,                                sample: "inherit" },
  { label: "Serifada", value: "Georgia, 'Times New Roman', serif", sample: "Georgia, serif" },
  { label: "Moderna",  value: "'Trebuchet MS', Arial, sans-serif", sample: "'Trebuchet MS', sans-serif" },
  { label: "Código",   value: "'Courier New', Courier, monospace", sample: "monospace" },
];

/* ─── Shared button ─────────────────────────────────────────────────────── */
interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

function ToolbarButton({
  active, onClick, title, children,
}: { active?: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onMouseDown={(e) => { e.preventDefault(); onClick(); }}
      style={{
        minWidth: 36, height: 34, padding: "0 10px",
        borderRadius: 7, border: `1px solid ${active ? GOLD : BORDER}`,
        backgroundColor: active ? `${GOLD}18` : WHITE,
        color: active ? GOLD : NAVY,
        fontSize: 13, fontWeight: 700, cursor: "pointer",
        fontFamily: "inherit", display: "flex", alignItems: "center",
        justifyContent: "center", gap: 4, whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <div style={{ width: 1, height: 24, backgroundColor: BORDER, margin: "0 2px", flexShrink: 0 }} />;
}

/* ─── Dropdown — uses render-prop so TypeScript stays happy ─────────────── */
function ToolbarDropdown({
  label, children,
}: { label: React.ReactNode; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        onMouseDown={(e) => { e.preventDefault(); setOpen((o) => !o); }}
        style={{
          height: 34, padding: "0 10px", borderRadius: 7,
          border: `1px solid ${open ? GOLD : BORDER}`,
          backgroundColor: open ? `${GOLD}08` : WHITE,
          color: NAVY, fontSize: 13, fontWeight: 600,
          cursor: "pointer", fontFamily: "inherit",
          display: "flex", alignItems: "center", gap: 5, whiteSpace: "nowrap",
        }}
      >
        {label}
        <span style={{ fontSize: 10, color: MUTED }}>▾</span>
      </button>
      {open && (
        <div
          style={{
            position: "absolute", top: "calc(100% + 4px)", left: 0, zIndex: 50,
            backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 10,
            boxShadow: "0 8px 24px rgba(0,0,0,0.12)", overflow: "hidden", minWidth: 160,
          }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}

function DropdownItem({
  label, active, onClick, fontFamily,
}: { label: string; active?: boolean; onClick: () => void; fontFamily?: string }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => { e.preventDefault(); onClick(); }}
      style={{
        width: "100%", textAlign: "left", padding: "9px 14px",
        background: active ? `${GOLD}12` : "none",
        border: "none", borderBottom: `1px solid ${BORDER}`,
        cursor: "pointer", fontSize: 13, fontWeight: active ? 700 : 500,
        color: active ? GOLD : NAVY, fontFamily: fontFamily ?? "inherit",
      }}
    >
      {label}
    </button>
  );
}

/* ─── Toolbar ───────────────────────────────────────────────────────────── */
function Toolbar({ editor }: { editor: Editor }) {
  const addLink = () => {
    const prev = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("URL do link:", prev ?? "https://");
    if (url === null) return;
    if (!url.trim()) { editor.chain().focus().extendMarkRange("link").unsetLink().run(); return; }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  };

  const currentFontSize   = editor.getAttributes("textStyle").fontSize as string | null ?? null;
  const currentFont       = editor.getAttributes("textStyle").fontFamily as string | null ?? null;
  const currentFontLabel  = FONT_FAMILIES.find((f) => f.value === currentFont)?.label  ?? "Fonte";
  const currentSizeLabel  = FONT_SIZES.find((s) => s.value === currentFontSize)?.label ?? "Tamanho";

  return (
    <div style={{
      display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4,
      padding: "8px 10px", borderBottom: `1px solid ${BORDER}`, backgroundColor: "#fafafa",
    }}>

      {/* Família tipográfica */}
      <ToolbarDropdown label={currentFontLabel}>
        {(close) => FONT_FAMILIES.map((f) => (
          <DropdownItem
            key={f.label} label={f.label} active={currentFont === f.value}
            fontFamily={f.sample}
            onClick={() => {
              f.value
                ? editor.chain().focus().setFontFamily(f.value).run()
                : editor.chain().focus().unsetFontFamily().run();
              close();
            }}
          />
        ))}
      </ToolbarDropdown>

      {/* Tamanho */}
      <ToolbarDropdown label={currentSizeLabel}>
        {(close) => FONT_SIZES.map((s) => (
          <DropdownItem
            key={s.label} label={s.label} active={currentFontSize === s.value}
            fontFamily={s.value ? `${s.value}/1 sans-serif` : undefined}
            onClick={() => {
              s.value
                ? (editor.chain().focus() as any).setFontSize(s.value).run()
                : (editor.chain().focus() as any).unsetFontSize().run();
              close();
            }}
          />
        ))}
      </ToolbarDropdown>

      <Divider />

      {/* Formatação inline */}
      <ToolbarButton title="Negrito (Ctrl+B)" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
        <b>N</b>
      </ToolbarButton>
      <ToolbarButton title="Itálico (Ctrl+I)" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <i>I</i>
      </ToolbarButton>
      <ToolbarButton title="Sublinhado (Ctrl+U)" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}>
        <span style={{ textDecoration: "underline" }}>S</span>
      </ToolbarButton>

      <Divider />

      {/* Estrutura */}
      <ToolbarButton title="Título grande" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
        Título
      </ToolbarButton>
      <ToolbarButton title="Subtítulo" active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
        Subtítulo
      </ToolbarButton>

      <Divider />

      {/* Listas */}
      <ToolbarButton title="Lista com marcadores" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        • Lista
      </ToolbarButton>
      <ToolbarButton title="Lista numerada" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        1. Lista
      </ToolbarButton>

      <Divider />

      <ToolbarButton title="Citação em destaque" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        ❝ Citação
      </ToolbarButton>
      <ToolbarButton title="Inserir link" active={editor.isActive("link")} onClick={addLink}>
        🔗 Link
      </ToolbarButton>
    </div>
  );
}

/* ─── Main component ────────────────────────────────────────────────────── */
export default function RichTextEditor({ value, onChange, placeholder }: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      // StarterKit v3 already bundles link + underline — disable them here to avoid
      // "Duplicate extension names" warnings, then re-add with our custom config below.
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: false,
        underline: false,
      }),
      Link.configure({ openOnClick: false, autolink: false }),
      Underline,
      TextStyle,
      FontFamily,
      FontSize,
    ],
    content: value || "",
    onUpdate: ({ editor: ed }) => onChange(ed.getHTML()),
    editorProps: {
      attributes: {
        style: `outline:none; min-height:260px; padding:16px; font-size:15px; line-height:1.75; color:${NAVY}`,
      },
    },
  });

  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value || "", { emitUpdate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, value]);

  return (
    <div style={{ border: `1px solid ${BORDER}`, borderRadius: 12, overflow: "hidden", backgroundColor: WHITE }}>
      {editor && <Toolbar editor={editor} />}
      <div style={{ position: "relative" }}>
        {editor && editor.isEmpty && placeholder && (
          <div style={{ position: "absolute", top: 16, left: 16, color: MUTED, fontSize: 15, pointerEvents: "none" }}>
            {placeholder}
          </div>
        )}
        <EditorContent editor={editor} />
      </div>
      <style>{`
        .ProseMirror h2 { font-size: 1.45em; font-weight: 800; color: ${NAVY}; margin: 1em 0 0.4em; }
        .ProseMirror h3 { font-size: 1.2em;  font-weight: 800; color: ${NAVY}; margin: 0.8em 0 0.35em; }
        .ProseMirror p  { margin: 0.5em 0; }
        .ProseMirror ul { list-style-type: disc;    padding-left: 1.5em; margin: 0.5em 0; }
        .ProseMirror ol { list-style-type: decimal; padding-left: 1.5em; margin: 0.5em 0; }
        .ProseMirror li { margin: 0.25em 0; }
        .ProseMirror a  { color: ${GOLD}; text-decoration: underline; }
        .ProseMirror blockquote { border-left: 3px solid ${GOLD}; padding-left: 14px; color: ${MUTED}; margin: 0.8em 0; font-style: italic; }
        .ProseMirror u  { text-decoration: underline; }
      `}</style>
    </div>
  );
}
