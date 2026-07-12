import { useAppStore } from '../../stores/appStore';
import { Shield, Zap } from 'lucide-react';

export default function StatusBar() {
  const { mode } = useAppStore();

  return (
    <div className="flex items-center justify-between px-5 py-2.5
                    border-t border-[var(--color-fs-border)]
                    text-[11px] text-[var(--color-fs-text-muted)]">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1">
          <Shield size={11} />
          <span>Local</span>
        </div>
        <div className="flex items-center gap-1">
          <Zap size={11} />
          <span>{mode === 'always-on' ? 'Always On' : 'On Demand'}</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span>FlowState</span>
        <span className="opacity-40">v0.1.0</span>
      </div>
    </div>
  );
}
