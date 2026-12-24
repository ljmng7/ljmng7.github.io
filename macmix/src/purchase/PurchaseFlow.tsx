import { useCallback, useEffect, useRef, useState } from 'react';
import { IoArrowForward, IoLogoApple } from 'react-icons/io5';
import { publicUrl } from '../lib/sitePaths';
import {
  detectBrowserLocale,
  isRTLLocale,
  STRINGS,
  type ActivateStrings,
} from './i18n';
import {
  CheckmarkSymbol,
  DocumentOnDocumentSymbol,
  KeyFillSymbol,
  MacMixSymbol,
} from './SfSymbols';
import { useSuperellipse } from './useSuperellipse';
import studioIconLight from './studio-icon.png';
import studioIconDark from './studio-icon-dark.png';
import './purchase.css';

const HANDOFF_REFRESH_AFTER_MS = 85_000;
const HANDOFF_MAX_AGE_MS = 100_000;
const FOCUS_REFRESH_SETTLE_MS = 600;
const COPY_RESET_MS = 5_000;
const DOWNLOAD_MENU_CLOSE_DELAY = 160;

const DOWNLOAD_BASE_URL = 'https://download.jazminli.com/MacMix/';
const DOWNLOAD_VARIANTS = [
  { id: 'universal', name: 'Universal', file: 'MacMix.dmg', detailKey: 'downloadAllMacs' },
  { id: 'apple-silicon', name: 'Apple Silicon', file: 'MacMix-Apple-Silicon.dmg', detailKey: 'downloadAppleSilicon' },
  { id: 'intel', name: 'Intel', file: 'MacMix-Intel.dmg', detailKey: 'downloadIntel' },
] as const;

export interface PurchaseFlowConfig {
  mode: 'test' | 'live';
  apiBase: string;
  checkoutHost: string;
  appScheme: string;
  storageKey: string;
  homeURL?: string;
}

type Plan = 'single' | 'three' | 'upgrade';
type Receipt = {id: string; proof: string; plan: Exclude<Plan, 'upgrade'>};
type Handoff = {url: string; createdAt: number};
type State = 'idle' | 'starting' | 'verifying' | 'ready' | 'unavailable' | 'error';

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');

function parsePlan(raw: string | null): Plan | null {
  if (raw === 'single') return 'single';
  if (raw === 'three') return 'three';
  if (raw === 'upgrade') return 'upgrade';
  return null;
}

function readInitialQuery(mode: 'test' | 'live') {
  const query = new URLSearchParams(location.search);
  const completing = query.get('complete') === '1';
  const explicitPlan = parsePlan(query.get('plan'));
  // In Live Mode, visiting /activate/ with no query parameters should never
  // unexpectedly launch a checkout session.
  const plan: Plan | null = explicitPlan ?? (mode === 'test' || completing ? 'single' : null);
  return { completing, plan };
}

function resolveReceipt(storageKey: string, completing: boolean, plan: Plan | null): Receipt | null {
  if (!plan || plan === 'upgrade') return null;
  if (completing) {
    const old = sessionStorage.getItem(storageKey);
    if (old) {
      try {
        const r = JSON.parse(old) as Receipt;
        if (/^[a-f0-9]{32}$/.test(r.id) && /^[a-f0-9]{64}$/.test(r.proof) && r.plan === plan) return r;
      } catch { /* no usable receipt */ }
    }
    return null; // Do not reconstruct an order from a payment or key in the URL.
  }
  // Always start a fresh receipt when initiating checkout so a completed or
  // expired session in the same tab is never reused.
  const r: Receipt = {id: hex(16), proof: hex(32), plan};
  sessionStorage.setItem(storageKey, JSON.stringify(r));
  return r;
}

function DownloadMenuButton({
  variant,
  t,
}: {
  variant: 'header' | 'inline';
  t: ActivateStrings;
}) {
  const isHeader = variant === 'header';
  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLAnchorElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const squircle = useSuperellipse<HTMLAnchorElement>(isHeader ? 14 : 18);

  const setButtonRef = useCallback((el: HTMLAnchorElement | null) => {
    triggerRef.current = el;
    squircle.ref(el);
  }, [squircle]);

  const cancelClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const closeMenu = () => {
    cancelClose();
    setIsOpen(false);
    setIsPinned(false);
  };

  useEffect(() => cancelClose, []);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) closeMenu();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMenu();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const onEnter = () => {
    if (!canHover()) return;
    cancelClose();
    setIsOpen(true);
  };

  const onLeave = () => {
    if (!canHover() || isPinned) return;
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setIsOpen(false);
    }, DOWNLOAD_MENU_CLOSE_DELAY);
  };

  const onTriggerClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    cancelClose();
    if (isOpen && isPinned) {
      closeMenu();
      return;
    }
    setIsOpen(true);
    setIsPinned(true);
  };

  const onBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!menuRef.current?.contains(e.relatedTarget as Node | null)) closeMenu();
  };

  return (
    <div
      ref={menuRef}
      className={`dl-menu dl-menu--${variant}${isOpen ? ' is-open' : ''}`}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onBlur={onBlur}
    >
      {isHeader ? (
        <a
          ref={setButtonRef}
          style={squircle.style}
          className="header-dl-btn"
          href={DOWNLOAD_BASE_URL + DOWNLOAD_VARIANTS[0].file}
          role="button"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          onClick={onTriggerClick}
        >
          <span className="header-dl-btn__content">
            <IoLogoApple className="header-dl-btn__apple" aria-hidden="true" />
            <span className="header-dl-btn__label">{t.headerDownload}</span>
            <IoArrowForward className="header-dl-btn__arrow" aria-hidden="true" />
          </span>
        </a>
      ) : (
        <a
          ref={setButtonRef}
          style={squircle.style}
          className="activate-btn activate-btn--secondary"
          href={DOWNLOAD_BASE_URL + DOWNLOAD_VARIANTS[0].file}
          role="button"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          onClick={onTriggerClick}
        >
          <span>{t.downloadInline}</span>
        </a>
      )}

      <div className="dl-panel" role="menu" aria-label={t.downloadMenuLabel}>
        <div className="dl-list">
          {DOWNLOAD_VARIANTS.map((item) => (
            <a
              key={item.id}
              className="dl-item"
              href={DOWNLOAD_BASE_URL + item.file}
              download={item.file}
              role="menuitem"
              tabIndex={isOpen ? 0 : -1}
              onClick={closeMenu}
            >
              <span className="dl-item__name" dir="ltr">{item.name}</span>
              <span className="dl-item__detail">{t[item.detailKey]}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

function StudioIcon() {
  return (
    <picture className="activate-icon">
      <source srcSet={studioIconDark} media="(prefers-color-scheme: dark)" />
      <img src={studioIconLight} alt="" />
    </picture>
  );
}

export function PurchaseFlow({ config }: { config: PurchaseFlowConfig }) {
  const isTest = config.mode === 'test';
  const [locale] = useState(detectBrowserLocale);
  const t = STRINGS[locale];
  const [{ completing, plan }] = useState(() => readInitialQuery(config.mode));
  const [receipt] = useState(() => resolveReceipt(config.storageKey, completing, plan));
  const isUpgrade = plan === 'upgrade';
  const [upgradeReceipt] = useState(() => {
    if (!isUpgrade || !completing) return null;
    try {
      const value = sessionStorage.getItem(config.storageKey + '.upgrade');
      return value && /^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(value) ? value : null;
    } catch { return null; }
  });
  const [state, setState] = useState<State>(() => {
    if (!plan) return 'idle';
    return completing ? 'verifying' : 'starting';
  });
  const [license, setLicense] = useState('');
  const [copied, setCopied] = useState(false);
  const [opening, setOpening] = useState(false);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [handoffError, setHandoffError] = useState(false);

  const handoffRef = useRef<Handoff | null>(null);
  const preparePromiseRef = useRef<Promise<Handoff | null> | null>(null);
  const clickedLinkRef = useRef<{url: string; at: number} | null>(null);
  const focusRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const changelogSquircle = useSuperellipse<HTMLAnchorElement>(14);
  const primaryAnchorSquircle = useSuperellipse<HTMLAnchorElement>(18);
  const primaryButtonSquircle = useSuperellipse<HTMLButtonElement>(18);
  const retrySquircle = useSuperellipse<HTMLButtonElement>(18);

  const isThree = plan === 'three';
  const planSubtitle = plan && !isUpgrade ? (isThree ? t.planThree : t.planSingle) : null;

  useEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = isRTLLocale(locale) ? 'rtl' : 'ltr';
    document.title = isTest ? `${t.pageTitle} (Test)` : t.pageTitle;
  }, [isTest, locale, t.pageTitle]);

  useEffect(() => () => {
    if (copyResetTimerRef.current) clearTimeout(copyResetTimerRef.current);
  }, []);

  const post = useCallback(async (action: string, body: object) => {
    const r = await fetch(config.apiBase + action, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(body),
    });
    if (action === 'upgrade-status' && r.status === 403) return {status: 'unavailable'};
    if (!r.ok) throw new Error(`Request failed (${r.status})`);
    return r.json();
  }, [config.apiBase]);

  useEffect(() => {
    if (!plan) return;
    let disposed = false;
    let attempts = 0;
    if (isUpgrade ? !upgradeReceipt : !receipt) { setState('unavailable'); return; }
    const poll = async () => {
      if (disposed || completed.current) return;
      try {
        const r = isUpgrade
          ? await post('upgrade-status', {receipt: upgradeReceipt})
          : await post('status', {id: receipt!.id, proof: receipt!.proof});
        if (disposed) return;
        if (r.status === 'ready' && (isUpgrade || (typeof r.licenseKey === 'string' && r.licenseKey.length > 0 && r.licenseKey.length <= 256))) {
          completed.current = true;
          if (!isUpgrade) setLicense(r.licenseKey);
          setState('ready');
        } else if (r.status === 'unavailable') {
          completed.current = true;
          setState('unavailable');
        }
      } catch { /* allow delivery delays, never interpret the provider URL as authorization */ }
      finally {
        if (!disposed && !completed.current) {
          attempts++;
          if (attempts < 24) timer.current = setTimeout(poll, 5000);
          else setState('unavailable');
        }
      }
    };
    (async () => {
      if (completing) { void poll(); return; }
      if (isUpgrade || !receipt) { setState('unavailable'); return; }
      try {
        const session = await post('create', receipt);
        if (disposed) return;
        const next = new URL(session.checkoutURL);
        if (next.protocol !== 'https:' || next.hostname !== config.checkoutHost || !next.pathname.startsWith('/session/')) {
          throw Error('wrong checkout');
        }
        location.replace(next.toString());
      } catch { if (!disposed) setState('error'); }
    })();
    return () => { disposed = true; if (timer.current) clearTimeout(timer.current); };
  }, [completing, config.checkoutHost, plan, post, receipt, isUpgrade, upgradeReceipt]);

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(license);
      if (copyResetTimerRef.current) clearTimeout(copyResetTimerRef.current);
      setCopied(true);
      copyResetTimerRef.current = setTimeout(() => {
        copyResetTimerRef.current = null;
        setCopied(false);
      }, COPY_RESET_MS);
    } catch {
      setCopied(false);
    }
  }

  // Coalesce concurrent token preparations. Silent background refreshes leave
  // an existing valid link clickable while a fresh capability is fetched.
  const prepareHandoff = useCallback((showBusy: boolean): Promise<Handoff | null> => {
    if (!receipt) return Promise.resolve(null);
    if (preparePromiseRef.current) {
      if (showBusy) setOpening(true);
      return preparePromiseRef.current;
    }
    if (showBusy) setOpening(true);
    setHandoffError(false);
    const task = (async (): Promise<Handoff | null> => {
      try {
        const r = await post('handoff', {id: receipt.id, proof: receipt.proof});
        if (typeof r.token !== 'string' || !/^[a-f0-9]{64}$/.test(r.token)) throw Error('bad claim');
        const next: Handoff = {
          url: `${config.appScheme}://purchase/claim?receipt=${receipt.id}&token=${r.token}`,
          createdAt: Date.now(),
        };
        handoffRef.current = next;
        clickedLinkRef.current = null;
        setHandoff(next);
        return next;
      } catch {
        const current = handoffRef.current;
        const stillUsable = !showBusy && current !== null
          && Date.now() - current.createdAt <= HANDOFF_MAX_AGE_MS
          && clickedLinkRef.current?.url !== current.url;
        if (!stillUsable) {
          handoffRef.current = null;
          setHandoff(null);
          setHandoffError(true);
        }
        return null;
      } finally {
        preparePromiseRef.current = null;
        setOpening(false);
      }
    })();
    preparePromiseRef.current = task;
    return task;
  }, [config.appScheme, post, receipt]);

  // Used when the prefetched link is missing, expired, or was already clicked
  // (e.g. immediate retry after cancelling Safari's prompt): fetches a fresh
  // single-use token and opens the app immediately in the same user click.
  const openFreshHandoff = useCallback(async () => {
    const next = await prepareHandoff(true);
    if (!next) return;
    clickedLinkRef.current = {url: next.url, at: Date.now()};
    window.location.assign(next.url);
  }, [prepareHandoff]);

  const ready = state === 'ready';

  useEffect(() => {
    if (!ready || !receipt) return;
    void prepareHandoff(true);

    const cancelPendingFocusRefresh = () => {
      if (focusRefreshTimerRef.current) {
        clearTimeout(focusRefreshTimerRef.current);
        focusRefreshTimerRef.current = null;
      }
    };

    const scheduleRefreshIfNeeded = (delayMs: number) => {
      cancelPendingFocusRefresh();
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
      const current = handoffRef.current;
      const needsRefresh = !current
        || clickedLinkRef.current !== null
        || Date.now() - current.createdAt > HANDOFF_REFRESH_AFTER_MS;
      if (!needsRefresh) return;
      focusRefreshTimerRef.current = setTimeout(() => {
        focusRefreshTimerRef.current = null;
        if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
        void prepareHandoff(false);
      }, delayMs);
    };

    const onFocus = () => scheduleRefreshIfNeeded(FOCUS_REFRESH_SETTLE_MS);
    const onBlur = () => cancelPendingFocusRefresh();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') scheduleRefreshIfNeeded(FOCUS_REFRESH_SETTLE_MS);
      else cancelPendingFocusRefresh();
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const current = handoffRef.current;
      if (!clickedLinkRef.current && (!current || Date.now() - current.createdAt > HANDOFF_REFRESH_AFTER_MS)) {
        void prepareHandoff(false);
      }
    }, 5000);

    return () => {
      cancelPendingFocusRefresh();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearInterval(interval);
    };
  }, [ready, receipt, prepareHandoff]);

  function handleOpenLinkClick(event: React.MouseEvent<HTMLAnchorElement>) {
    const current = handoffRef.current;
    const isFreshAndUnused = current !== null
      && Date.now() - current.createdAt <= HANDOFF_MAX_AGE_MS
      && clickedLinkRef.current?.url !== current.url;
    if (!isFreshAndUnused) {
      event.preventDefault();
      void openFreshHandoff();
      return;
    }
    clickedLinkRef.current = {url: current.url, at: Date.now()};
    // Valid prefetched capability: let the browser's native anchor open the app directly.
  }

  const homeHref = config.homeURL ?? publicUrl('/');
  const changelogHref = publicUrl('/changelog');

  return (
    <div className="activate-page">
      <header className="activate-header">
        <div className="activate-header__inner">
          <div className="activate-brand-lockup">
            <a className="activate-brand" href={homeHref} dir="ltr">
              <MacMixSymbol className="activate-brand__symbol" />
              <span className="activate-brand__name">
                <strong>MacMix</strong>
                <span>Studio</span>
              </span>
            </a>
            {isTest && <span className="activate-brand__tag" dir="ltr">TEST</span>}
          </div>

          <nav className="activate-nav" aria-label={t.navLabel}>
            <a
              ref={changelogSquircle.ref}
              style={changelogSquircle.style}
              className="header-changelog-btn"
              href={changelogHref}
              aria-label={t.changelog}
            >
              <img
                className="header-changelog-btn__icon"
                src={publicUrl('/assets/MacMix/svgs/text.square.and.bookmark.fill.svg')}
                alt=""
                aria-hidden="true"
              />
              <span>{t.changelog}</span>
            </a>

            <DownloadMenuButton variant="header" t={t} />
          </nav>
        </div>
      </header>

      <main className="activate-main">
        <section className="activate-content" aria-live="polite">
          {ready && isUpgrade ? (
            <>
              <div className="activate-hero">
                <StudioIcon />
                <h1>{t.upgradeTitle}</h1>
              </div>
              <div className="activate-actions activate-actions--single">
                <a ref={primaryAnchorSquircle.ref} style={primaryAnchorSquircle.style}
                  className="activate-btn activate-btn--primary" href={`${config.appScheme}://purchase/upgrade`}>
                  <span>{t.openMacMix}</span>
                </a>
              </div>
            </>
          ) : ready ? (
            <>
              <div className="activate-hero">
                <StudioIcon />
                <h1>
                  {t.thankYouTrailingPunct ? (
                    <span className="activate-zh-title">
                      {t.thankYouTitle}
                      <span className="activate-zh-punct">{t.thankYouTrailingPunct}</span>
                    </span>
                  ) : (
                    t.thankYouTitle
                  )}
                </h1>
                {planSubtitle && <p className="activate-plan">{planSubtitle}</p>}
              </div>

              <div className="activate-license-wrap">
                <div className="activate-key-capsule">
                  <KeyFillSymbol className="activate-key-icon" />
                  <input
                    id="license"
                    dir="ltr"
                    value={license}
                    readOnly
                    spellCheck={false}
                    autoComplete="off"
                    aria-label={t.licenseKeyLabel}
                    onFocus={e => e.target.select()}
                  />
                  <button
                    type="button"
                    className={`activate-copy-btn${copied ? ' is-copied' : ''}`}
                    onClick={copyKey}
                    aria-label={t.copyAriaLabel}
                  >
                    <span className="activate-copy-icon" aria-hidden="true">
                      <span className={`activate-copy-glyph ${copied ? 'activate-copy-glyph--hidden' : 'activate-copy-glyph--visible'}`}>
                        <DocumentOnDocumentSymbol className="activate-copy-svg" />
                      </span>
                      <span className={`activate-copy-glyph ${copied ? 'activate-copy-glyph--visible' : 'activate-copy-glyph--hidden'}`}>
                        <CheckmarkSymbol className="activate-copy-svg activate-copy-svg--check" />
                      </span>
                    </span>
                    <span className="activate-copy-text">
                      <span className={`activate-copy-word ${copied ? 'activate-copy-word--hidden' : 'activate-copy-word--visible'}`}>
                        {t.copy}
                      </span>
                      <span className={`activate-copy-word ${copied ? 'activate-copy-word--visible' : 'activate-copy-word--hidden'}`}>
                        {t.copied}
                      </span>
                    </span>
                  </button>
                </div>
              </div>

              <div className="activate-actions">
                <div className="activate-actions-row">
                  <DownloadMenuButton variant="inline" t={t} />

                  {handoff && !opening ? (
                    <a
                      ref={primaryAnchorSquircle.ref}
                      style={primaryAnchorSquircle.style}
                      className="activate-btn activate-btn--primary"
                      href={handoff.url}
                      onClick={handleOpenLinkClick}
                    >
                      <span>{t.activateInMacMix}</span>
                    </a>
                  ) : (
                    <button
                      ref={primaryButtonSquircle.ref}
                      style={primaryButtonSquircle.style}
                      type="button"
                      className="activate-btn activate-btn--primary"
                      disabled={opening}
                      onClick={() => void openFreshHandoff()}
                    >
                      {opening && <span className="activate-btn-spinner" aria-hidden="true" />}
                      <span>{opening ? t.preparing : t.activateInMacMix}</span>
                    </button>
                  )}
                </div>

                {handoffError && (
                  <p className="activate-error" role="alert">
                    {t.handoffError}
                  </p>
                )}
              </div>
            </>
          ) : state === 'idle' ? (
            <>
              <div className="activate-hero">
                <StudioIcon />
                <h1>{t.idleTitle}</h1>
                <p className="activate-sub">{t.idleSubtitle}</p>
              </div>

              <div className="activate-actions">
                <div className="activate-actions-row">
                  <DownloadMenuButton variant="inline" t={t} />
                  <a
                    ref={primaryAnchorSquircle.ref}
                    style={primaryAnchorSquircle.style}
                    className="activate-btn activate-btn--primary"
                    href={homeHref}
                  >
                    <span>{t.backToMacMix}</span>
                  </a>
                </div>
              </div>
            </>
          ) : state === 'starting' || state === 'verifying' ? (
            <div className="activate-hero activate-hero--loading">
              <StudioIcon />
              <div className="activate-loading-row">
                <span className="activate-spinner" aria-hidden="true" />
                <h1>{state === 'starting' ? t.openingCheckout : t.confirmingPurchase}</h1>
              </div>
            </div>
          ) : (
            <>
              <div className="activate-hero">
                <StudioIcon />
                <h1>{isUpgrade ? t.upgradeUnavailableTitle : t.unavailableTitle}</h1>
                <p className="activate-sub">{isUpgrade ? t.upgradeUnavailableSubtitle : t.unavailableSubtitle}</p>
              </div>

              <div className="activate-actions activate-actions--single">
                <button
                  ref={retrySquircle.ref}
                  style={retrySquircle.style}
                  type="button"
                  className="activate-btn activate-btn--secondary"
                  onClick={() => location.reload()}
                >
                  <span>{t.tryAgain}</span>
                </button>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
