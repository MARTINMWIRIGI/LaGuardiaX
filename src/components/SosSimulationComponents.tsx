import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Shield,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DeviceTelemetrySnapshot, FamilyMember } from '../types/guardian';

function playSosSimulationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [0, 0.28, 0.56].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.1, now + offset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.23);
    });
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    // Audio playback blocked
  }
}

export const EmergencySosPanicCard: React.FC<{
  familyName: string | null;
  memberCount: number;
  isSimulationActive: boolean;
  simulationAcknowledged: boolean;
  onTriggerSosSimulation: () => void;
  onOpenActiveSimulation: () => void;
  onEndSimulation: () => void;
}> = ({
  familyName,
  memberCount,
  isSimulationActive,
  simulationAcknowledged,
  onTriggerSosSimulation,
  onOpenActiveSimulation,
  onEndSimulation,
}) => {
  return (
    <section
      className={`rounded-2xl bg-white text-[#0B162C] p-5 sm:p-6 shadow-sm ${
        isSimulationActive ? 'border-2 border-[#DC2626]' : 'border border-[#DC2626]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-[#0B162C]">
              Emergency SOS Panic
            </h2>
            <p className="text-xs text-[#475569]">
              {familyName
                ? `Target: ${familyName} (${memberCount} member(s))`
                : 'Target: Self-test workflow preview'}
            </p>
          </div>
        </div>

        <span
          className={`text-xs font-bold tracking-wide ${
            isSimulationActive ? 'text-[#DC2626]' : 'text-[#D97706]'
          }`}
        >
          ALERT SIMULATION
        </span>
      </div>

      <p className="mt-3 text-xs text-[#475569] leading-relaxed">
        Safety Simulation Mode: Immediately walks through the family emergency SOS dispatch workflow without triggering real remote alarms or background tracking.
      </p>

      {isSimulationActive ? (
        <div className="mt-4 space-y-3">
          <div
            className={`rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs font-bold ${
              simulationAcknowledged
                ? 'bg-[#D1FAE5] text-[#059669]'
                : 'bg-[#FEE2E2] text-[#DC2626]'
            }`}
          >
            {simulationAcknowledged ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <BellRing className="w-4 h-4 shrink-0" />
            )}
            <span>
              {simulationAcknowledged
                ? 'SOS Simulation Active · Family Acknowledged'
                : 'SOS Alert Simulation Active'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenActiveSimulation}
              className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] transition-colors cursor-pointer"
            >
              View Live Workflow
            </button>
            <button
              type="button"
              onClick={onEndSimulation}
              className="min-h-[48px] px-5 py-2.5 rounded-xl border border-[#DC2626] text-[#DC2626] text-sm font-semibold hover:bg-[#FEE2E2] transition-colors cursor-pointer"
            >
              End
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onTriggerSosSimulation}
          className="mt-4 w-full min-h-[54px] px-5 py-3 rounded-xl bg-[#DC2626] text-white text-sm font-bold flex items-center justify-center gap-2.5 hover:bg-[#B91C1C] active:scale-[0.99] transition-all cursor-pointer"
        >
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>TRIGGER EMERGENCY SOS</span>
        </button>
      )}
    </section>
  );
};

export const SosWorkflowSimulationDialog: React.FC<{
  open: boolean;
  simulationId: string;
  deviceName: string;
  senderName: string;
  familyName: string | null;
  members: FamilyMember[];
  telemetry: DeviceTelemetrySnapshot;
  acknowledged: boolean;
  onSimulateAcknowledge: () => void;
  onMinimize: () => void;
  onEndSimulation: () => void;
}> = ({
  open,
  simulationId,
  deviceName,
  senderName,
  familyName,
  members,
  telemetry,
  acknowledged,
  onSimulateAcknowledge,
  onMinimize,
  onEndSimulation,
}) => {
  const [workflowStage, setWorkflowStage] = useState(1);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    if (!open) return;
    setWorkflowStage(1);
    if (soundEnabled) playSosSimulationChime();
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([180, 90, 180]);
    }

    const t1 = window.setTimeout(() => setWorkflowStage(2), 550);
    const t2 = window.setTimeout(() => setWorkflowStage(3), 1250);
    const t3 = window.setTimeout(() => setWorkflowStage(4), 2000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [open, simulationId]);

  useEffect(() => {
    if (!open) return;
    setElapsedSeconds(0);
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [open, simulationId]);

  if (!open) return null;

  const networkLabel =
    telemetry.networkType === 'WIFI'
      ? 'Wi-Fi'
      : telemetry.networkType === 'CELLULAR'
      ? 'Cellular'
      : telemetry.networkType === 'ETHERNET'
      ? 'Ethernet'
      : 'Offline';

  const mins = String(Math.floor(elapsedSeconds / 60)).padStart(2, '0');
  const secs = String(elapsedSeconds % 60).padStart(2, '0');
  const formattedTime = `${mins}:${secs}`;

  const recipientCountText =
    members.length > 0 ? `${members.length} family member(s)` : 'local self-test recipient';

  const steps = [
    {
      num: 1,
      title: 'Trigger Captured',
      detail: `SOS button event logged (${simulationId}) on ${deviceName}`,
      completed: workflowStage >= 2,
      active: workflowStage === 1,
    },
    {
      num: 2,
      title: 'Location & Telemetry Snapshot',
      detail: `GPS ${telemetry.gpsEnabled ? 'On' : 'Off'} · Battery ${telemetry.batteryPercent}% · ${networkLabel}`,
      completed: workflowStage >= 3,
      active: workflowStage === 2,
    },
    {
      num: 3,
      title: 'Family Alert Broadcast (Simulated)',
      detail: `Simulating push notification delivery to ${recipientCountText}`,
      completed: workflowStage >= 4,
      active: workflowStage === 3,
    },
    {
      num: 4,
      title: 'Family Acknowledgment',
      detail: acknowledged
        ? 'Family member acknowledged SOS simulation'
        : 'Awaiting family acknowledgment response',
      completed: acknowledged,
      active: workflowStage === 4 && !acknowledged,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/85 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-simulation-title"
    >
      <div className="w-full max-w-lg rounded-3xl bg-[#10223D] border border-[#1E3A5F] text-white p-6 shadow-2xl space-y-5 my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#DC2626] text-white flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 id="sos-simulation-title" className="font-display text-lg font-bold text-white">
                Emergency SOS Alert Workflow
              </h2>
              <p className="text-xs text-white/75 font-mono tabular-nums">
                {simulationId} · Active {formattedTime}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              aria-label={soundEnabled ? 'Mute alert sound' : 'Enable alert sound'}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-white/75 hover:bg-white/10"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onMinimize}
              aria-label="Minimize SOS workflow"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-white/75 hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <p className="text-xs font-bold tracking-wide text-[#DC2626] bg-[#FEE2E2] rounded-lg px-3 py-1.5 inline-block">
          SAFETY SIMULATION MODE · NO REAL ALARMS SENT
        </p>

        {/* Timeline Card */}
        <div className="rounded-2xl bg-white text-[#0B162C] p-5 space-y-4">
          <div className="flex items-center justify-between text-xs text-[#475569] border-b border-[#D5E1F0] pb-3">
            <span>
              Sender: <strong className="text-[#0B162C]">{senderName}</strong>
            </span>
            <span>{familyName ?? 'Self-Test Preview'}</span>
          </div>

          <div className="space-y-3.5">
            {steps.map((step) => (
              <div key={step.num} className="flex items-start gap-3">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                    step.completed
                      ? 'bg-[#D1FAE5] text-[#059669]'
                      : step.active
                      ? 'bg-[#FEE2E2] text-[#DC2626]'
                      : 'bg-[#F3F7FC] text-[#475569]'
                  }`}
                >
                  {step.completed ? <CheckCircle2 className="w-4 h-4" /> : step.num}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#0B162C]">{step.title}</p>
                  <p className="text-xs text-[#475569]">{step.detail}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Recipient Status */}
          <div className="pt-3 border-t border-[#D5E1F0] space-y-2">
            <p className="text-xs font-semibold text-[#475569]">
              Simulated Recipient Dispatch ({members.length})
            </p>
            {members.length === 0 ? (
              <div className="rounded-xl bg-[#F3F7FC] px-3 py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-[#0B162C]">{senderName} (Self-Test)</span>
                <span
                  className={`font-semibold ${
                    acknowledged
                      ? 'text-[#059669]'
                      : workflowStage >= 3
                      ? 'text-[#DC2626]'
                      : 'text-[#D97706]'
                  }`}
                >
                  {acknowledged
                    ? 'Ack (Sim)'
                    : workflowStage >= 3
                    ? 'Alert Sent (Sim)'
                    : 'Queued'}
                </span>
              </div>
            ) : (
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {members.map((member) => (
                  <div
                    key={member.userId}
                    className="rounded-xl bg-[#F3F7FC] px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0B162C] truncate">{member.displayName}</p>
                      <p className="text-[#475569]">
                        {member.roleLabel === 'OWNER'
                          ? 'Family Owner · Simulated Push'
                          : 'Family Member · Simulated Push'}
                      </p>
                    </div>
                    <span
                      className={`font-semibold shrink-0 ${
                        acknowledged
                          ? 'text-[#059669]'
                          : workflowStage >= 3
                          ? 'text-[#DC2626]'
                          : 'text-[#D97706]'
                      }`}
                    >
                      {acknowledged
                        ? 'Ack (Sim)'
                        : workflowStage >= 3
                        ? 'Alert Sent (Sim)'
                        : 'Queued'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-2.5">
          {!acknowledged && (
            <button
              type="button"
              onClick={onSimulateAcknowledge}
              disabled={workflowStage < 3}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-[#5393FF] text-[#5393FF] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#5393FF]/10 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Shield className="w-4 h-4" />
              <span>Simulate Family Acknowledgment</span>
            </button>
          )}

          <button
            type="button"
            onClick={onEndSimulation}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#DC2626] text-white text-sm font-bold hover:bg-[#B91C1C] transition-colors cursor-pointer"
          >
            {acknowledged ? 'Complete & Close SOS Simulation' : 'Cancel SOS Simulation'}
          </button>

          <button
            type="button"
            onClick={onMinimize}
            className="w-full min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold text-white/80 hover:text-white transition-colors cursor-pointer"
          >
            Keep Active &amp; Return to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
};
