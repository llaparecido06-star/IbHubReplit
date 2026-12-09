import { useState } from "react";
import type { InputHTMLAttributes } from "react";
import { Link } from "wouter";
import "./landing.css";
import "./auth.css";

const base = import.meta.env.BASE_URL;

const svg = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const AlertIcon = () => (<svg {...svg} style={{ flex: "none", marginTop: 1 }}><path d="M12 3l10 18H2L12 3z" /><path d="M12 10v5M12 18.5v.01" /></svg>);
export const CheckIcon = () => (<svg {...svg} width={14} height={14} strokeWidth={3}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>);
export const DotIcon = () => (<svg {...svg} width={14} height={14}><circle cx="12" cy="12" r="5" /></svg>);
export const CameraIcon = () => (<svg {...svg} width={26} height={26}><path d="M4 8h3l2-3h6l2 3h3v11H4V8z" /><circle cx="12" cy="13" r="3.5" /></svg>);
export const PencilIcon = () => (<svg {...svg} width={22} height={22}><path d="M4 20l1-4L16 5l3 3L8 19l-4 1z" /></svg>);
export const GlobeIcon = () => (<svg {...svg} width={30} height={30}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></svg>);

function EyeIcon({ off }: { off: boolean }) {
  return off ? (
    <svg {...svg}><path d="M3 3l18 18" /><path d="M10.6 6.2A9.7 9.7 0 0 1 12 6c5 0 8.5 4 9.5 6-.5 1-1.6 2.6-3.2 3.9M6.3 7.7C4.2 9.1 2.8 11 2.5 12c1 2 4.5 6 9.5 6 1.2 0 2.3-.2 3.3-.6" /><path d="M9.9 10a3 3 0 0 0 4.1 4.1" /></svg>
  ) : (
    <svg {...svg}><path d="M2.5 12C3.5 10 7 6 12 6s8.5 4 9.5 6c-1 2-4.5 6-9.5 6s-8.5-4-9.5-6z" /><circle cx="12" cy="12" r="3" /></svg>
  );
}

/** Header bar with the logo, shared by login and signup. */
export function AuthBar() {
  return (
    <header className="au-bar">
      <Link href="/" aria-label="ibhub">
        <img src={`${base}logo-ibhub-branco.png`} alt="ibhub" width={96} height={48} style={{ height: 32, width: "auto" }} />
      </Link>
    </header>
  );
}

/** Password input with a show/hide button. */
export function PasswordInput({ id, label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { id: string; label: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="au-pw">
      <input id={id} {...rest} type={show ? "text" : "password"} className="au-input" style={{ paddingRight: 48 }} />
      <button type="button" className="au-eye" onClick={() => setShow((v) => !v)} aria-label={label} aria-pressed={show}>
        <EyeIcon off={show} />
      </button>
    </div>
  );
}
