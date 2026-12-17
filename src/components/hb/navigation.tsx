"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useRef, useEffect } from "react";
import { Pause, Play, ChevronRight, Menu, X } from "lucide-react";
import Image from "next/image";
import { preload } from "react-dom";
import { getSupportedVideoMimeType } from "@/lib/media-url";
import type { Website } from "@/lib/site";
import { marketFor, markets, productionContact, productionPaths } from "@/lib/production-links";

type Nav = Website["navigation"];

export function contactHref(path: string) {
  const slug = path.split("/")[1];
  if (slug === "rentals" && path.split("/")[2]) return "/contact?type=rental&item=" + path.split("/")[2];
  if (slug === "work" && path.split("/")[2]) return "/contact?type=production&project=" + path.split("/")[2];
  return slug === "rentals" ? "/contact?type=rental" : productionContact(slug);
}

export function Header({ navigation: n, logo }: { navigation: Nav; logo: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <header
      className="hb-header"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          close();
          toggle.current?.focus();
        }
      }}
    >
      <a className="hb-skip" href="#main">
        Skip to content
      </a>
      <Link onClick={close} href="/" className="hb-brand" aria-label="Hot Beam Productions home">
        <span style={{ maskImage: 'url("' + logo + '")' }} />
      </Link>
      <button
        className="hb-menu"
        ref={toggle}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="site-links"
      >
        {open ? <X size={19} /> : <Menu size={19} />} {open ? "Close" : "Menu"}
      </button>
      <nav aria-label="Main navigation" id="site-links" className={"hb-links" + (open ? " is-open" : "")}>
        {n.links.map((link, i) => {
          const current =
            path === link.href ||
            path.startsWith(link.href + "/") ||
            (link.href === "/production" && productionPaths.some((key) => key === path.slice(1)));
          return (
            <Link key={i} href={link.href} onClick={close} aria-current={current ? "page" : undefined}>
              {link.label}
            </Link>
          );
        })}
      </nav>
      <Link className="hb-contact" href={contactHref(path)} onClick={close}>
        {n.contactLabel}
      </Link>
    </header>
  );
}

export function Markets({ navigation: n }: { navigation: Nav }) {
  const path = usePathname();
  return (
    <nav aria-label="Event production" className="hb-markets">
      {[n.concerts, n.corporate, n.festivals].map((label, i) => (
        <Link
          key={markets[i]}
          href={"/" + markets[i]}
          aria-current={
            path === "/" + markets[i]
              ? "page"
              : marketFor(path.slice(1)) === markets[i]
                ? "location"
                : undefined
          }
        >
          <span>{label}</span>
          <ChevronRight aria-hidden="true" />
        </Link>
      ))}
    </nav>
  );
}

const phoneScreen = "(max-width: 700px) and (orientation: portrait)";

export function Reel({ reel }: { reel: Website["home"]["reel"] }) {
  if (reel.videoUrl && reel.imageUrl) preload(reel.imageUrl, { as: "image", fetchPriority: "high" });
  const media = useRef<HTMLVideoElement>(null);
  const wantsPlayback = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const video = media.current;
    if (!video) return;
    const phone = reel.mobileVideoUrl ? window.matchMedia(phoneScreen) : null;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const rect = video.getBoundingClientRect();
    let inView = rect.bottom > 0 && rect.top < window.innerHeight;
    let primed = false;
    let startTimer: number | undefined;

    function startWhenReady() {
      if (!video?.buffered.length || video.buffered.end(0) < 0.85) return;
      startPlayback();
    }
    function stopWaiting() {
      window.clearTimeout(startTimer);
      video?.removeEventListener("progress", startWhenReady);
      video?.removeEventListener("canplay", startWhenReady);
    }
    function startPlayback() {
      stopWaiting();
      primed = true;
      syncPlayback();
    }
    function syncPlayback() {
      if (!video) return;
      if (!wantsPlayback.current || !inView || document.hidden) {
        video.pause();
        return;
      }
      if (!video.paused) return;
      // Hold the matching poster during the first burst of page downloads.
      // Manual play bypasses this wait. Some mobile browsers also ignore preload.
      if (!primed) {
        if (startTimer === undefined) {
          video.addEventListener("progress", startWhenReady);
          video.addEventListener("canplay", startWhenReady);
          startTimer = window.setTimeout(startPlayback, 2200);
          video.preload = "auto";
        }
        return;
      }
      video.muted = true;
      void video.play().catch(() => {
        // Browsers in power-saving mode may require a tap to begin.
      });
    }
    function changeFraming() {
      if (!video) return;
      // Video sources are selected on load. Recheck after rotation or an admin preview resize.
      const time = video.currentTime;
      video.load();
      if (time > 0) video.currentTime = time;
      syncPlayback();
    }
    function preferenceChanged() {
      wantsPlayback.current = !motion.matches && !connection?.saveData;
      syncPlayback();
    }
    preferenceChanged();
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncPlayback();
    });
    observer.observe(video);
    phone?.addEventListener("change", changeFraming);
    motion.addEventListener("change", preferenceChanged);
    document.addEventListener("visibilitychange", syncPlayback);
    return () => {
      stopWaiting();
      observer.disconnect();
      phone?.removeEventListener("change", changeFraming);
      motion.removeEventListener("change", preferenceChanged);
      document.removeEventListener("visibilitychange", syncPlayback);
    };
  }, [reel.videoUrl, reel.mobileVideoUrl, failed]);

  function togglePlayback() {
    const video = media.current;
    if (!video) return;
    wantsPlayback.current = video.paused;
    if (video.paused) void video.play().catch(() => setFailed(true));
    else video.pause();
  }

  return (
    <figure className="hb-reel" aria-label="Hot Beam showreel" style={{ position: "relative" }}>
      {reel.videoUrl && !failed ? (
        <>
          <video
            ref={media}
            aria-label={reel.alt}
            style={{ objectFit: "cover" }}
            playsInline
            loop
            muted
            poster={reel.imageUrl}
            preload="none"
            onPlaying={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={(event) => {
              // A mobile source error bubbles here before the browser tries the main loop.
              if (event.target === event.currentTarget) setFailed(true);
            }}
          >
            {reel.mobileVideoUrl && (
              <source
                media={phoneScreen}
                src={reel.mobileVideoUrl}
                type={getSupportedVideoMimeType(reel.mobileVideoUrl)}
              />
            )}
            <source
              src={reel.videoUrl}
              type={getSupportedVideoMimeType(reel.videoUrl)}
              onError={() => setFailed(true)}
            />
          </video>
          <button
            type="button"
            onClick={togglePlayback}
            aria-label={playing ? "Pause showreel" : "Play showreel"}
          >
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
        </>
      ) : (
        <Image
          sizes="100vw"
          unoptimized
          fill
          priority
          style={{ objectFit: "cover" }}
          src={reel.imageUrl}
          alt={reel.alt}
        />
      )}
    </figure>
  );
}
