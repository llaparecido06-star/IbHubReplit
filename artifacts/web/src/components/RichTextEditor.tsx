import React, { useEffect } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const BORDER = "#e5e7eb";
const MUTED = "#8a93a2";
const WHITE = "#ffffff";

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
        fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center",
        gap: 4, whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <div style={{ width: 1, height: 24, backgroundColor: BORDER, margin: "0 2px", flexShrink: 0 }} />;
}

function Toolbar({ editor }: { editor: Editor }) {
  const addLink = () => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("URL do link:", previous ?? "https://");
    if (url === null) return;
    if (url.trim() === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  };

  return (
    <div style={{
      display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4, padding: "8px 10px",
      borderBottom: `1px solid ${BORDER}`, backgroundColor: "#fafafa",
    }}>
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

      {/* Títulos */}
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

      {/* Extras */}
      <ToolbarButton title="Citação em destaque" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        ❝ Citação
      </ToolbarButton>
      <ToolbarButton title="Inserir link" active={editor.isActive("link")} onClick={addLink}>
        🔗 Link
      </ToolbarButton>
    </div>
  );
}

export default function RichTextEditor({ value, onChange, placeholder }: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] } }),
      // autolink: false — avoids duplicate 'link' extension warning with StarterKit
      Link.configure({ openOnClick: false, autolink: false }),
      Underline,
    ],
    content: value || "",
    onUpdate: ({ editor: ed }) => onChange(ed.getHTML()),
    editorProps: {
      attributes: {
        style: "outline:none; min-height:260px; padding:16px; font-size:15px; line-height:1.75; color:" + NAVY,
      },
    },
  });

  // Keep editor content in sync when value is loaded async (e.g. editing).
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
        .ProseMirror h3 { font-size: 1.2em; font-weight: 800; color: ${NAVY}; margin: 0.8em 0 0.35em; }
        .ProseMirror p  { margin: 0.5em 0; }
        .ProseMirror ul { list-style-type: disc; padding-left: 1.5em; margin: 0.5em 0; }
        .ProseMirror ol { list-style-type: decimal; padding-left: 1.5em; margin: 0.5em 0; }
        .ProseMirror li { margin: 0.25em 0; }
        .ProseMirror a  { color: ${GOLD}; text-decoration: underline; }
        .ProseMirror blockquote { border-left: 3px solid ${GOLD}; padding-left: 14px; color: ${MUTED}; margin: 0.8em 0; font-style: italic; }
        .ProseMirror u  { text-decoration: underline; }
      `}</style>
    </div>
  );
}
