"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ArrowUpRight, LogOut } from "lucide-react";
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase";
import type { ContentSection } from "@/lib/content-types";

type Access = {
  editor: { email: string; canReadInquiries: boolean };
  sections: ContentSection[];
  local: boolean;
};
type WorkspaceContext = Access & {
  request: <T>(path: string, init?: RequestInit) => Promise<T>;
  update: (section: ContentSection) => void;
};

const Context = createContext<WorkspaceContext | null>(null);
export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error("Sign in to the website editor.");
  return value;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function Logo() {
  return (
    <Link href="/admin" className="hb-mark">
      <Image src="/reel/logo.webp" width={145} height={76} unoptimized alt="Hot Beam Productions" priority />
      <span>Admin</span>
    </Link>
  );
}

function Masthead({ access, onExit }: { access: Access; onExit: () => void }) {
  const pathname = usePathname();
  const tabs = [
    ...(access.editor.canReadInquiries
      ? [
          ["Dashboard", "/admin"],
          ["Inquiries", "/admin/inquiries"],
          ["Reports", "/admin/reports"],
        ]
      : []),
    ["Pages", "/admin/pages"],
    ["Projects", "/admin/portfolio"],
    ["Equipment", "/admin/rentals"],
    ["Resources", "/admin/resources"],
  ];
  const current =
    pathname === "/admin" || pathname === "/admin/login"
      ? tabs[0][1]
      : (tabs.find(
          ([, url]) => url !== "/admin" && (pathname === url || pathname.startsWith(url + "/")),
        )?.[1] ?? "/admin/pages");
  return (
    <header className="hb-mast">
      <div className="hb-wrap">
        <div className="hb-account">
          <Logo />
          <span className="hb-person">{access.local ? "Local preview" : access.editor.email}</span>
          <a href="/" target="_blank" rel="noopener" className="hb-inline">
            View site <ArrowUpRight size={17} />
          </a>
          {!access.local && (
            <button className="hb-inline" onClick={onExit} aria-label="Sign out" title="Sign out">
              <LogOut size={17} />
            </button>
          )}
        </div>
        <nav
          aria-label="Administration"
          className={access.editor.canReadInquiries ? "hb-staff-nav" : undefined}
        >
          {tabs.map(([title, href]) => (
            <Link key={href} href={href} aria-current={current === href ? "page" : undefined}>
              {title}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function Workspace({ local, children }: { local: boolean; children: ReactNode }) {
  const [data, setData] = useState<Access | null>(null);
  const [pending, setPending] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState("");
  const configured = local || isFirebaseConfigured();

  const request = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const headers = new Headers(init?.headers);
      if (!local) {
        const user = getFirebaseAuth().currentUser;
        if (!user) throw new Error("Your session has ended. Please sign in again.");
        headers.set("Authorization", "Bearer " + (await user.getIdToken()));
      }
      const response = await fetch(path, { ...init, headers, cache: "no-store" });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload) {
        throw new Error(payload?.error || "Unable to load this request. Please try again.");
      }
      return payload as T;
    },
    [local],
  );

  useEffect(() => {
    if (!configured) return;
    let generation = 0;
    async function authenticate(active: boolean) {
      const current = ++generation;
      setData(null);
      setSignedIn(active);
      setPending(active);
      setError("");
      if (!active) return;
      try {
        const access = await request<Access>("/api/admin/content");
        if (generation === current) setData(access);
      } catch (failure) {
        if (generation === current) setError(errorMessage(failure));
      } finally {
        if (generation === current) setPending(false);
      }
    }
    if (local) {
      void authenticate(true);
      return () => {
        generation++;
      };
    }
    const unsubscribe = onAuthStateChanged(getFirebaseAuth(), (user) => {
      void authenticate(Boolean(user));
    });
    return () => {
      generation++;
      unsubscribe();
    };
  }, [configured, local, request]);

  async function signIn() {
    setPending(true);
    setError("");
    try {
      const google = new GoogleAuthProvider();
      google.setCustomParameters({
        hd: process.env.NEXT_PUBLIC_ADMIN_EMAIL_DOMAIN || "hotbeamproductions.com",
        prompt: "select_account",
      });
      await signInWithPopup(getFirebaseAuth(), google);
    } catch {
      setPending(false);
      setError("Google sign-in did not complete. Allow pop-ups and try again.");
    }
  }

  function update(section: ContentSection) {
    setData((previous) => {
      if (!previous) return null;
      const sections = [...previous.sections];
      const i = sections.findIndex((item) => item.key === section.key);
      if (i === -1) sections.unshift(section);
      else if (!section.draft && !section.published) sections.splice(i, 1);
      else sections[i] = section;
      return { ...previous, sections };
    });
  }

  return (
    <div className="hb-admin">
      {data ? (
        <Context.Provider value={{ ...data, request, update }}>
          <Masthead
            access={data}
            onExit={() => {
              if (window.confirm("Sign out of Hot Beam? Unsaved edits will be lost.")) {
                void fetch("/api/admin/media", { method: "DELETE" }).finally(() =>
                  signOut(getFirebaseAuth()),
                );
              }
            }}
          />
          <main className="hb-wrap hb-content">
            {local && (
              <p className="hb-note">Local preview · Changes stay on this computer. Delivery is simulated.</p>
            )}
            {children}
          </main>
        </Context.Provider>
      ) : (
        <>
          <header className="hb-mast">
            <div className="hb-wrap hb-account">
              <Logo />
            </div>
          </header>
          <main className="hb-login">
            <h1>Staff sign in</h1>
            {!configured ? (
              <p role="alert">Staff sign-in is unavailable. Check the Firebase configuration.</p>
            ) : pending ? (
              <p role="status">Checking your access…</p>
            ) : (
              <>
                {error && (
                  <p className="hb-error" role="alert">
                    {error}
                  </p>
                )}
                {(signedIn || local) && (
                  <button className="hb-button" onClick={() => location.reload()}>
                    Retry
                  </button>
                )}
                {signedIn && !local && (
                  <button className="hb-button" onClick={() => signOut(getFirebaseAuth())}>
                    Sign out
                  </button>
                )}
                {!local && !signedIn && (
                  <>
                    <p>Use your authorized Hot Beam account to edit the website.</p>
                    <button className="hb-button primary" onClick={signIn}>
                      Sign in with Google
                    </button>
                  </>
                )}
              </>
            )}
          </main>
        </>
      )}
    </div>
  );
}
