import React from 'react';
import { Lock, ShieldCheck, Smartphone } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface WelcomeAuthScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  authError: string | null;
  pendingInviteCode?: string | null;
}

export const WelcomeAuthScreen: React.FC<WelcomeAuthScreenProps> = ({
  onSignIn,
  isSigningIn,
  authError,
  pendingInviteCode,
}) => {
  return (
    <div className="min-h-screen bg-[#0A1628] text-white flex flex-col">
      {/* Top Brand Bar */}
      <header className="w-full border-b border-[#1E3A5F] bg-[#10223D]/80 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/img_launcher_emblem_1796834712289.jpg"
              alt="GuardianX shield emblem"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover border border-[#1E3A5F]"
            />
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              GuardianX Family
            </span>
          </div>
          <PWAInstallButton variant="header" />
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-5 sm:px-6 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Hero Artwork + Headline */}
        <div className="lg:col-span-6 space-y-6">
          <div className="rounded-3xl overflow-hidden bg-[#10223D] border border-[#1E3A5F]">
            <img
              src="/src/assets/images/img_welcome_hero_1796834711525.jpg"
              alt="GuardianX protective shield illustration"
              referrerPolicy="no-referrer"
              className="w-full h-56 sm:h-64 object-cover"
            />
          </div>

          <div className="space-y-3">
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
              GuardianX Family
            </h1>
            <p className="text-base font-semibold text-[#5393FF]">
              Family Safety. Device Security. Peace of Mind.
            </p>
            <p className="text-sm text-white/80 leading-relaxed">
              Authenticate your account to register this device, establish a private family circle, and verify live device safety readiness.
            </p>
          </div>
        </div>

        {/* Right: Crisp White Zero-Trust Security Card + Google Sign-In CTA */}
        <div className="lg:col-span-6">
          <div className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-6 sm:p-8 shadow-sm space-y-5">
            {pendingInviteCode && (
              <div className="rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] p-4 space-y-3">
                <div>
                  <p className="text-xs font-bold text-[#1D4ED8]">
                    Family Invite Link Ready · Code {pendingInviteCode}
                  </p>
                  <p className="text-xs text-[#1E3A8A] mt-1 leading-relaxed">
                    Sign in with Google below to install GuardianX, accept permissions, and register this device to your family circle in one guided step.
                  </p>
                </div>
                <PWAInstallButton variant="card" />
              </div>
            )}

            <h2 className="font-display text-lg font-bold text-[#0B162C]">
              Zero-Trust Family Protection
            </h2>

            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#0B162C]">
                    Private Group Isolation
                  </h3>
                  <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">
                    Only authenticated members with an active invite code can view family device status.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#0B162C]">
                    Explicit Member Consent
                  </h3>
                  <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">
                    Every member authenticates with Google and accepts location-sharing terms before joining.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#0B162C]">
                    Real-Time Device Telemetry
                  </h3>
                  <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">
                    Live hardware verification for permissions, GPS, battery, and network connectivity.
                  </p>
                </div>
              </div>
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded-xl bg-[#FEE2E2] px-4 py-3 text-xs font-medium text-[#DC2626]"
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-[#2979FF] hover:bg-[#1E63D6] text-white text-sm font-semibold flex items-center justify-center gap-3 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                />
              </svg>
              <span>
                {isSigningIn
                  ? 'Authenticating...'
                  : pendingInviteCode
                  ? 'Sign in with Google to Join & Setup'
                  : 'Sign in with Google'}
              </span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
