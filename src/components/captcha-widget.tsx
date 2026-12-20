import { useEffect, useRef } from 'react';

/**
 * Optional hCaptcha widget. Renders nothing until VITE_HCAPTCHA_SITE_KEY is
 * set (and the matching secret is configured in Supabase Auth → Attack
 * Protection). When enabled, Supabase rejects OTP/verify calls without a
 * token, so the login page passes the token through to GoTrue.
 */

const SITE_KEY = ((import.meta.env.VITE_HCAPTCHA_SITE_KEY as string | undefined) ?? '').trim();

/**
 * CAPTCHA is intentionally dormant for launch (no added friction). To turn
 * it on: set this to true AND enable it in Supabase → Authentication →
 * Attack Protection (the secret is already stored there). The widget,
 * token plumbing in auth.tsx/login.tsx, and CSP allowances stay in place.
 */
const CAPTCHA_ACTIVE = false;

export const captchaEnabled = CAPTCHA_ACTIVE && SITE_KEY.length > 0;

type HCaptchaApi = {
  render: (
    container: HTMLElement,
    params: {
      sitekey: string;
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    },
  ) => string;
  remove: (id: string) => void;
  reset: (id: string) => void;
};

declare global {
  interface Window {
    hcaptcha?: HCaptchaApi;
  }
}

let scriptPromise: Promise<HCaptchaApi> | null = null;

function loadHCaptcha(): Promise<HCaptchaApi> {
  if (window.hcaptcha) return Promise.resolve(window.hcaptcha);
  scriptPromise ??= new Promise<HCaptchaApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://js.hcaptcha.com/1/api.js';
    script.async = true;
    script.onload = () => (window.hcaptcha ? resolve(window.hcaptcha) : reject(new Error('hCaptcha failed to load')));
    script.onerror = () => reject(new Error('hCaptcha failed to load'));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export function CaptchaWidget({
  onToken,
  resetKey = 0,
}: {
  onToken: (token: string | null) => void;
  resetKey?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!captchaEnabled || !hostRef.current) return undefined;
    let widgetId: string | null = null;
    let cancelled = false;
    onToken(null);
    loadHCaptcha()
      .then((api) => {
        if (cancelled || !hostRef.current || widgetId !== null) return;
        widgetId = api.render(hostRef.current, {
          sitekey: SITE_KEY,
          callback: (token) => onToken(token),
          'expired-callback': () => onToken(null),
          'error-callback': () => onToken(null),
        });
      })
      .catch(() => onToken(null));
    return () => {
      cancelled = true;
      if (widgetId !== null && window.hcaptcha) {
        try { window.hcaptcha.remove(widgetId); } catch { /* already gone */ }
      }
    };
    // Re-render (fresh token) whenever resetKey changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  if (!captchaEnabled) return null;
  return <div ref={hostRef} className="flex justify-center" data-testid="captcha-widget" aria-label="Verification check" />;
}
