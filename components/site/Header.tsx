"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ContactCard } from "@/components/ContactCard";
import { CommandPalette } from "./CommandPalette";
import { ToolsMenu } from "./ToolsMenu";
import { Logo } from "@/components/Logo";
import { ArrowRight, ChevronDown, Close, Menu, Moon, Sun, User } from "./icons";
import { applyTheme } from "./theme";
import { TopBanner } from "./chrome/TopBanner";
import { MegaMenu } from "./chrome/MegaMenu";
import { MobileMenu, NAV } from "./chrome/MobileMenu";
import { LanguageSwitcher } from "./chrome/LanguageSwitcher";

const NAV_ITEM = "font-display flex min-h-11 items-center whitespace-nowrap border-b-2 px-2 min-[1440px]:px-2.5 text-sm font-semibold transition-colors";
const ICON_BUTTON =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-high hover:text-ink-2";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * En-tête « intelligent », même comportement que celui de www : il s'efface quand on
 * descend dans la page et revient dès qu'on remonte. Seule `transform` est animée, et
 * seulement quand l'en-tête est replié (sinon aucune transformation : le panneau des outils,
 * positionné en `fixed`, reste calé sur la fenêtre). Il ne se replie jamais tant qu'un menu
 * est ouvert ou que le focus clavier est dedans.
 *
 * Le bandeau haut est posé ici, avec une cale de sa hauteur : chaque page garde ainsi sa
 * propre marge haute sans passer sous le bandeau.
 */
export function Header() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mega, setMega] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [dark, setDark] = useState<boolean | null>(null);

  const headerRef = useRef<HTMLElement>(null);
  const megaTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const focusMegaOnOpen = useRef(false);

  useEffect(() => () => clearTimeout(megaTimeout.current), []);

  useEffect(() => {
    let lastY = window.scrollY;
    let downStreak = 0;
    let ticking = false;
    let frame = 0;
    // 8 px de mouvement pour filtrer les tremblements, 96 px depuis le haut avant d'autoriser
    // le repli ; deux lectures vers le bas de suite pour se replier, une seule vers le haut.
    const DELTA = 8;
    const TOP_ZONE = 96;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - lastY;
        setScrolled(y > 8);
        if (y <= TOP_ZONE) {
          downStreak = 0;
          setHidden(false);
        } else if (delta > DELTA) {
          downStreak += 1;
          if (downStreak >= 2) setHidden(true);
        } else if (delta < -DELTA) {
          downStreak = 0;
          setHidden(false);
        }
        lastY = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  // L'état du thème est lu sur la classe posée par le script de démarrage :
  // c'est la seule source qui soit juste dès le premier rendu client.
  useEffect(() => {
    const sync = () => setDark(document.documentElement.classList.contains("dark"));
    sync();
    window.addEventListener("konsent-theme", sync);
    return () => window.removeEventListener("konsent-theme", sync);
  }, []);

  // Tout menu se referme au changement de page.
  useEffect(() => {
    setMenuOpen(false);
    setMega(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  // Le panneau mobile se referme si la fenêtre passe à la largeur du menu de bureau.
  useEffect(() => {
    if (!menuOpen) return;
    const desktop = window.matchMedia("(min-width: 1280px)");
    const onChange = () => {
      if (desktop.matches) setMenuOpen(false);
    };
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, [menuOpen]);

  // Échap ferme le méga-menu ; le focus revient sur son déclencheur s'il était dans le panneau.
  useEffect(() => {
    if (!mega) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const inMega = headerRef.current?.querySelector("[data-mega-menu]")?.contains(document.activeElement);
      setMega(false);
      if (inMega) triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mega]);

  // Ouverture au clavier : le focus entre dans le panneau une fois rendu.
  useEffect(() => {
    if (!mega || !focusMegaOnOpen.current) return;
    focusMegaOnOpen.current = false;
    headerRef.current?.querySelector<HTMLElement>("[data-mega-menu] a")?.focus();
  }, [mega]);

  const closeAll = useCallback(() => {
    setMenuOpen(false);
    setMega(false);
  }, []);

  const openMega = () => {
    clearTimeout(megaTimeout.current);
    setMega(true);
  };
  const scheduleCloseMega = () => {
    megaTimeout.current = setTimeout(() => setMega(false), 200);
  };

  // Le panneau se ferme quand le focus quitte l'en-tête (`next` nul : clic en cours, ne pas fermer).
  const onHeaderBlur = (event: React.FocusEvent<HTMLElement>) => {
    if (!mega) return;
    const next = event.relatedTarget as Node | null;
    if (next && !event.currentTarget.contains(next)) setMega(false);
  };

  const folded = hidden && !menuOpen && !mega;

  return (
    <>
      <TopBanner />
      {/* Cale : la hauteur du bandeau fixe, pour que le contenu de la page ne passe pas dessous. */}
      <div aria-hidden="true" className="h-[var(--topbanner-h)]" />
      <header
        ref={headerRef}
        id="navigation"
        tabIndex={-1}
        data-scrolled={scrolled ? "true" : undefined}
        className={`site-chrome site-header fixed z-50 w-full outline-none ${
          folded ? "-translate-y-[calc(100%+var(--topbanner-h))]" : ""
        }`}
        style={{ top: "var(--topbanner-h)" }}
        onFocusCapture={() => setHidden(false)}
        onBlur={onHeaderBlur}
      >
        <div
          className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 xl:gap-2 min-[1440px]:max-w-[1400px] min-[1536px]:max-w-[1500px]"
          style={{ height: "var(--header-h)" }}
        >
          <Link href="/" className="relative z-50 flex shrink-0 items-center gap-2.5 rounded-lg" onClick={closeAll}>
            <Logo className="h-9 w-11" />
            <span className="flex flex-col leading-none max-[359.98px]:sr-only">
              <span className="font-display text-lg font-extrabold tracking-tight text-ink-2">Konsent</span>{" "}
              <span className="font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                by KAYZEN
              </span>
            </span>
            <span className="sr-only"> — accueil</span>
          </Link>

          <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Navigation principale">
            {NAV.map((item) => {
              const active = isActive(pathname, item.href);
              if (item.href === "/outils") {
                return (
                  <ToolsMenu
                    key={item.href}
                    active={
                      active ||
                      ["/comparer", "/auto-evaluation", "/badge", "/simulateur", "/analyse-en-lot"].some((p) =>
                        isActive(pathname, p),
                      )
                    }
                  />
                );
              }
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`${NAV_ITEM} ${
                    active ? "border-flame text-flame" : "border-transparent text-ink-2 hover:text-flame"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="relative" onMouseEnter={openMega} onMouseLeave={scheduleCloseMega}>
              <button
                ref={triggerRef}
                type="button"
                aria-expanded={mega}
                aria-controls="mega-group"
                onClick={() => (mega ? setMega(false) : openMega())}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    focusMegaOnOpen.current = true;
                    openMega();
                  }
                }}
                className={`${NAV_ITEM} gap-1 border-transparent ${mega ? "text-flame" : "text-ink-2 hover:text-flame"}`}
              >
                KAYZEN
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${mega ? "rotate-180" : ""}`}
                />
              </button>
            </div>
          </nav>

          <div className="relative z-50 flex items-center gap-1">
            <CommandPalette />
            <span className="hidden sm:contents">
              <ContactCard />
            </span>
            <LanguageSwitcher />
            <button
              type="button"
              onClick={() => applyTheme(dark ? "light" : "dark")}
              aria-label={dark ? "Passer en mode clair" : "Passer en mode sombre"}
              className={ICON_BUTTON}
            >
              {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>

            <div className="ml-1 hidden items-center gap-2 sm:flex">
              <Link
                href="/connexion"
                title="Mon espace (facultatif) : surveillance, alertes et historique de vos sites"
                className="font-display hidden h-11 w-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full text-sm font-semibold text-ink-2 transition-colors hover:text-flame xl:flex min-[1440px]:w-auto min-[1440px]:px-3"
              >
                {/* De 1280 à 1439 px, la place manque pour le texte : l'icône le remplace. */}
                <User className="h-[18px] w-[18px] min-[1440px]:hidden" />
                <span className="sr-only min-[1440px]:not-sr-only">Mon espace</span>
              </Link>
              <Link
                href="/#scan"
                className="font-display btn-primary group flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-flame px-5 text-sm font-bold text-on-primary"
              >
                Auditer mon site
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu-panel"
              className={`${ICON_BUTTON} !text-ink-2 xl:hidden`}
            >
              {menuOpen ? <Close className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              <span className="sr-only">{menuOpen ? "Fermer le menu" : "Ouvrir le menu"}</span>
            </button>
          </div>
        </div>

        {mega && <MegaMenu onMouseEnter={openMega} onMouseLeave={scheduleCloseMega} />}
      </header>

      <MobileMenu open={menuOpen} currentPath={pathname} onClose={closeAll} />
    </>
  );
}
