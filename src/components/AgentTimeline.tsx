import React from 'react';
import { Loader2, CheckCircle2, XCircle, ShieldAlert } from 'lucide-react';
import { AgentStep } from '../hooks/useWebSocket';

interface AgentTimelineProps {
  steps: AgentStep[];
}

const AgentTimeline: React.FC<AgentTimelineProps> = ({ steps }) => {
  if (steps.length === 0) return null;

  const getAgentColor = (name: string) => {
    switch (name.toLowerCase()) {
      case 'router':
        return 'text-sky-400 bg-sky-500/10 border-sky-500/20';
      case 'vision':
        return 'text-pink-400 bg-pink-500/10 border-pink-500/20';
      case 'coding':
        return 'text-purple-400 bg-purple-500/10 border-purple-500/20';
      case 'automation':
        return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
      case 'research':
        return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
      case 'memory':
        return 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20';
      default:
        return 'text-slate-400 bg-slate-500/10 border-slate-500/20';
    }
  };

  return (
    <div className="border border-white/5 rounded-xl bg-slate-950/40 p-4 space-y-3 shadow-inner my-3">
      <div className="flex items-center justify-between border-b border-white/5 pb-2 mb-1">
        <h4 className="text-xs font-semibold tracking-wider text-slate-400 uppercase flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 text-accent-purple" />
          Agent Execution Logs
        </h4>
        <span className="text-[10px] text-slate-500">Live Orchestration</span>
      </div>

      <div className="space-y-3">
        {steps.map((step) => (
          <div key={step.id} className="flex items-start gap-3 text-xs animate-fade-in">
            {/* Status Icon */}
            <div className="mt-0.5">
              {step.status === 'running' && (
                <Loader2 className="w-4 h-4 text-accent-blue animate-spin" />
              )}
              {step.status === 'completed' && (
                <CheckCircle2 className="w-4 h-4 text-accent-emerald" />
              )}
              {step.status === 'failed' && (
                <XCircle className="w-4 h-4 text-red-500" />
              )}
            </div>

            {/* Content */}
            <div className="flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 text-[10px] font-medium border rounded-full uppercase tracking-wider ${getAgentColor(step.agentName)}`}>
                  {step.agentName}
                </span>
                <span className="text-[10px] text-slate-500">
                  {step.timestamp.toLocaleTimeString()}
                </span>
              </div>
              <p className="text-slate-300 text-xs leading-relaxed">{step.message}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default AgentTimeline;
