import React, { useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  LogOut,
  RefreshCw,
  Share2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  FamilyInvite,
  formatFirestoreTimestamp,
  GuardianDashboardData,
} from '../types/guardian';
import { LocationConsentAgreementCard, MetadataRow } from './GuardianComponents';

interface FamilyScreenProps {
  data: GuardianDashboardData;
  previewInvite: FamilyInvite | null;
  isBusy: boolean;
  onCreateFamily: (familyName: string, acceptedTerms: boolean) => Promise<void>;
  onVerifyInvite: (inviteCode: string) => Promise<void>;
  onClearInvitePreview: () => void;
  onJoinFamily: (inviteCode: string, acceptedTerms: boolean) => Promise<void>;
  onRegenerateInviteCode: () => Promise<void>;
  onLeaveFamily: () => Promise<void>;
  onShowToastMessage: (msg: string) => void;
}

export const FamilyScreen: React.FC<FamilyScreenProps> = ({
  data,
  previewInvite,
  isBusy,
  onCreateFamily,
  onVerifyInvite,
  onClearInvitePreview,
  onJoinFamily,
  onRegenerateInviteCode,
  onLeaveFamily,
  onShowToastMessage,
}) => {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [familyName, setFamilyName] = useState('');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const family = data.familyGroup;
  const isOwner = family?.ownerId === data.userProfile?.userId;

  const getShareUrl = (code: string) => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/?invite=${encodeURIComponent(code)}`;
  };

  const handleCopyInvite = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedInvite(true);
      onShowToastMessage(`Invite code ${code} copied`);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      onShowToastMessage('Unable to access clipboard');
    }
  };

  const handleCopyInviteLink = async (code: string) => {
    const url = getShareUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      onShowToastMessage('Family setup link copied');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onShowToastMessage('Unable to access clipboard');
    }
  };

  const handleShareInviteLink = async (code: string, groupName: string) => {
    const url = getShareUrl(code);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Join ${groupName} on GuardianX Family`,
          text: `Tap this link to install GuardianX Family, accept permissions, and register your device in ${groupName} (Invite code: ${code}).`,
          url,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopyInviteLink(code);
  };

  if (!family) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <section className="rounded-3xl bg-[#10223D] border border-[#1E3A5F] p-6 space-y-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2979FF] text-white flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-white">
                Setup Family Circle
              </h1>
              <p className="text-xs text-white/75">
                Signed in as {data.userProfile?.displayName || data.userProfile?.email}
              </p>
            </div>
          </div>
          <p className="text-xs text-white/80 leading-relaxed pt-1">
            Create a new family group to generate an invite code, or join an existing group using an invite code shared by your family owner.
          </p>
        </section>

        <section className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-6 space-y-5">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F3F7FC] rounded-xl border border-[#D5E1F0]">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                onClearInvitePreview();
              }}
              className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'create'
                  ? 'bg-[#2979FF] text-white'
                  : 'text-[#475569] hover:text-[#0B162C]'
              }`}
            >
              Create Family
            </button>
            <button
              type="button"
              onClick={() => setMode('join')}
              className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'join'
                  ? 'bg-[#2979FF] text-white'
                  : 'text-[#475569] hover:text-[#0B162C]'
              }`}
            >
              Join via Code
            </button>
          </div>

          {mode === 'create' ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onCreateFamily(familyName, acceptedTerms);
              }}
              className="space-y-4"
            >
              <div>
                <label htmlFor="create-family-name" className="block text-xs font-semibold text-[#475569] mb-1.5">
                  Family Group Name (2–50 characters)
                </label>
                <input
                  id="create-family-name"
                  type="text"
                  minLength={2}
                  maxLength={50}
                  placeholder="e.g., Vance Family Circle"
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-[#D5E1F0] px-3.5 text-sm text-[#0B162C] focus:border-[#2979FF] focus:outline-none"
                  required
                />
              </div>

              <LocationConsentAgreementCard
                checked={acceptedTerms}
                onCheckedChange={setAcceptedTerms}
                id="create-family-terms"
              />

              <button
                type="submit"
                disabled={isBusy || familyName.trim().length < 2 || !acceptedTerms}
                className="w-full min-h-[50px] rounded-xl bg-[#2979FF] text-white text-sm font-semibold hover:bg-[#1E63D6] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isBusy ? 'Creating Family...' : 'Create Family & Generate Invite'}
              </button>
            </form>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onJoinFamily(inviteCodeInput, acceptedTerms);
              }}
              className="space-y-4"
            >
              <div>
                <label htmlFor="join-invite-code" className="block text-xs font-semibold text-[#475569] mb-1.5">
                  Invite Code (6–10 letters/numbers)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="join-invite-code"
                    type="text"
                    maxLength={10}
                    placeholder="e.g., A1B2C3D4"
                    value={inviteCodeInput}
                    onChange={(e) => {
                      const clean = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
                      setInviteCodeInput(clean);
                      if (previewInvite && previewInvite.id !== clean) {
                        onClearInvitePreview();
                      }
                    }}
                    className="flex-1 min-h-[46px] rounded-xl border border-[#D5E1F0] px-3.5 font-mono text-sm text-[#0B162C] focus:border-[#2979FF] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isBusy || inviteCodeInput.length < 6}
                    onClick={() => onVerifyInvite(inviteCodeInput)}
                    className="min-h-[46px] px-4 rounded-xl border border-[#2979FF] text-[#2979FF] text-sm font-semibold hover:bg-[#DCE9FF]/40 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    Verify
                  </button>
                </div>
              </div>

              {previewInvite && (
                <div className="rounded-xl bg-[#D1FAE5] p-3.5 flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#059669] shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-[#0B162C]">
                      Verified: {previewInvite.familyName}
                    </p>
                    <p className="text-xs text-[#475569]">Active invitation ready to join</p>
                  </div>
                </div>
              )}

              <LocationConsentAgreementCard
                checked={acceptedTerms}
                onCheckedChange={setAcceptedTerms}
                id="join-family-terms"
              />

              <button
                type="submit"
                disabled={isBusy || inviteCodeInput.length < 6 || !acceptedTerms}
                className="w-full min-h-[50px] rounded-xl bg-[#2979FF] text-white text-sm font-semibold hover:bg-[#1E63D6] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isBusy ? 'Joining Family...' : 'Accept Terms & Join Family'}
              </button>
            </form>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {showLeaveConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white text-[#0B162C] p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Leave {family.familyName}?</h2>
            <p className="text-sm text-[#475569]">
              Your member profile, location-sharing consent, and registered device entry will be removed from this family group.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowLeaveConfirm(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-[#475569] hover:bg-[#F3F7FC]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowLeaveConfirm(false);
                  await onLeaveFamily();
                }}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C]"
              >
                Leave Family
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Family Group Identity & Invite Code */}
      <section className="rounded-3xl bg-[#10223D] border border-[#1E3A5F] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#5393FF]">
              {isOwner ? 'Family Owner' : 'Family Member'}
            </p>
            <h1 className="font-display text-2xl font-bold text-white mt-0.5">
              {family.familyName}
            </h1>
          </div>

          {!isOwner && (
            <button
              type="button"
              onClick={() => setShowLeaveConfirm(true)}
              disabled={isBusy}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-[#DC2626] text-[#FEE2E2] text-xs font-semibold hover:bg-[#DC2626]/20 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Leave Family</span>
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-[#0A1628] border border-[#1E3A5F] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#162C4D] text-[#5393FF] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-white/70">Active Family Invitation Code</p>
              <p className="font-mono text-xl font-bold tracking-wider text-white tabular-nums">
                {family.inviteCode}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopyInvite(family.inviteCode)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#162C4D] text-white text-xs font-semibold hover:bg-[#1E3A5F] transition-colors cursor-pointer"
            >
              {copiedInvite ? <Check className="w-4 h-4 text-[#059669]" /> : <Copy className="w-4 h-4" />}
              <span>{copiedInvite ? 'Copied' : 'Copy Code'}</span>
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={onRegenerateInviteCode}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2979FF] text-white text-xs font-semibold hover:bg-[#1E63D6] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Rotate Code</span>
              </button>
            )}
          </div>
        </div>

        {/* Shareable 1-Link Onboarding URL */}
        <div className="rounded-2xl bg-[#0A1628] border border-[#1E3A5F] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#162C4D] text-[#5393FF] flex items-center justify-center shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">
                Share One-Tap Family Setup Link
              </p>
              <p className="text-xs text-white/70 mt-0.5">
                Prompts members to install GuardianX, accept permissions, and register their device automatically.
              </p>
              <p className="font-mono text-xs text-[#5393FF] mt-1 truncate">
                {getShareUrl(family.inviteCode)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyInviteLink(family.inviteCode)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#162C4D] text-white text-xs font-semibold hover:bg-[#1E3A5F] transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedLink ? <Check className="w-4 h-4 text-[#059669]" /> : <Copy className="w-4 h-4" />}
              <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShareInviteLink(family.inviteCode, family.familyName)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#2979FF] text-white text-xs font-semibold hover:bg-[#1E63D6] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>Share Link</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-white text-[#0B162C] p-4 space-y-2">
          <MetadataRow label="Family ID" value={family.id} monospace />
          <MetadataRow label="Created" value={formatFirestoreTimestamp(family.createdAt)} />
          <MetadataRow label="Members" value={`${data.members.length} active`} />
        </div>
      </section>

      {/* Family Members List */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-bold text-white">
          Family Members ({data.members.length})
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.members.map((member) => {
            const isSelf = member.userId === data.userProfile?.userId;
            const initials = member.displayName
              .split(' ')
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0].toUpperCase())
              .join('') || 'G';

            return (
              <div
                key={member.userId}
                className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-[#2979FF] text-white font-display text-sm font-bold flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-[#0B162C] truncate">
                          {member.displayName}
                        </h3>
                        {isSelf && (
                          <span className="text-[11px] font-bold text-[#003287] bg-[#DCE9FF] px-2 py-0.5 rounded-md">
                            You
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#475569] mt-0.5">
                        Joined {formatFirestoreTimestamp(member.joinedAt)}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                      member.roleLabel === 'OWNER'
                        ? 'bg-[#DCE9FF] text-[#003287]'
                        : 'bg-[#F3F7FC] text-[#0B162C]'
                    }`}
                  >
                    {member.roleLabel === 'OWNER' ? 'Owner' : 'Member'}
                  </span>
                </div>

                <div
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    member.locationSharingConsent
                      ? 'bg-[#D1FAE5] text-[#059669]'
                      : 'bg-[#FEE2E2] text-[#DC2626]'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {member.locationSharingConsent
                      ? 'Location-Sharing Consent Accepted'
                      : 'Location-Sharing Consent Revoked'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
