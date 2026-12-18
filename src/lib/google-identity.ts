/**
 * Loads Google Identity Services on demand for "Sign in with Google".
 *
 * Using the ID-token flow keeps the Google account chooser on our own origin
 * (memorisle.com) instead of Supabase's shared OAuth callback hostname
 * (<project-ref>.supabase.co), which Google displays to users. The credential
 * returned here is passed to supabase.auth.signInWithIdToken().
 */
export type GoogleCredentialResponse = {
  credential?: string;
};

export type GoogleIdentityApi = {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    ux_mode?: 'popup' | 'redirect';
    context?: 'signin' | 'signup' | 'use';
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      logo_alignment?: 'left' | 'center';
      width?: number;
    },
  ) => void;
};

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleIdentityApi;
      };
    };
  }
}

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let loadPromise: Promise<GoogleIdentityApi> | null = null;

export function loadGoogleIdentity(): Promise<GoogleIdentityApi> {
  const existing = window.google?.accounts?.id;
  if (existing) return Promise.resolve(existing);
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<GoogleIdentityApi>((resolve, reject) => {
    const script = document.createElement('script');

    const finish = () => {
      const api = window.google?.accounts?.id;
      if (api) {
        resolve(api);
      } else {
        script.remove();
        loadPromise = null;
        reject(new Error('Google Identity did not initialise'));
      }
    };
    const fail = () => {
      script.remove();
      loadPromise = null;
      reject(new Error('Google Identity script failed to load'));
    };

    script.addEventListener('load', finish, { once: true });
    script.addEventListener('error', fail, { once: true });
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  });
  return loadPromise;
}
