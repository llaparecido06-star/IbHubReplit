import React, { useEffect } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";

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
        minWidth: 32, height: 32, padding: "0 8px",
        borderRadius: 7, border: `1px solid ${active ? GOLD : BORDER}`,
        backgroundColor: active ? `${GOLD}18` : WHITE,
        color: active ? GOLD : NAVY,
        fontSize: 13, fontWeight: 700, cursor: "pointer",
        fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center",
      }}
    >
      {children}
    </button>
  );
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
      display: "flex", flexWrap: "wrap", gap: 6, padding: 8,
      borderBottom: `1px solid ${BORDER}`, backgroundColor: "#fafafa",
    }}>
      <ToolbarButton title="Negrito" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
        <b>B</b>
      </ToolbarButton>
      <ToolbarButton title="Itálico" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <i>I</i>
      </ToolbarButton>
      <ToolbarButton title="Título 2" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
        H2
      </ToolbarButton>
      <ToolbarButton title="Título 3" active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
        H3
      </ToolbarButton>
      <ToolbarButton title="Lista com marcadores" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        • —
      </ToolbarButton>
      <ToolbarButton title="Lista numerada" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        1.
      </ToolbarButton>
      <ToolbarButton title="Citação" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        ❝
      </ToolbarButton>
      <ToolbarButton title="Link" active={editor.isActive("link")} onClick={addLink}>
        🔗
      </ToolbarButton>
    </div>
  );
}

export default function RichTextEditor({ value, onChange, placeholder }: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] } }),
      // autolink: false — StarterKit already includes a link-detection path that
      // conflicts with the Link extension's own autolink, producing a "Duplicate
      // extension names: ['link']" warning. Disable it here; manual link insertion
      // via the toolbar is still fully functional.
      Link.configure({ openOnClick: false, autolink: false }),
    ],
    content: value || "",
    onUpdate: ({ editor: ed }) => onChange(ed.getHTML()),
    editorProps: {
      attributes: {
        style: "outline:none; min-height:240px; padding:14px; font-size:15px; line-height:1.7; color:" + NAVY,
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
          <div style={{ position: "absolute", top: 14, left: 14, color: MUTED, fontSize: 15, pointerEvents: "none" }}>
            {placeholder}
          </div>
        )}
        <EditorContent editor={editor} />
      </div>
      <style>{`
        .ProseMirror h2 { font-size: 1.4em; font-weight: 800; color: ${NAVY}; margin: 0.8em 0 0.4em; }
        .ProseMirror h3 { font-size: 1.2em; font-weight: 800; color: ${NAVY}; margin: 0.7em 0 0.35em; }
        .ProseMirror p { margin: 0.5em 0; }
        .ProseMirror ul, .ProseMirror ol { padding-left: 1.4em; margin: 0.5em 0; }
        .ProseMirror a { color: ${GOLD}; text-decoration: underline; }
        .ProseMirror blockquote { border-left: 3px solid ${GOLD}; padding-left: 12px; color: ${MUTED}; margin: 0.6em 0; }
      `}</style>
    </div>
  );
}
