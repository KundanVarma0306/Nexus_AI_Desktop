import React from 'react';

interface VoiceWaveformProps {
  isRecording: boolean;
}

const VoiceWaveform: React.FC<VoiceWaveformProps> = ({ isRecording }) => {
  if (!isRecording) return null;

  return (
    <div className="flex items-center justify-center space-x-1.5 py-3 px-4 bg-indigo-950/40 border border-indigo-500/20 rounded-xl animate-fade-in">
      <span className="text-xs text-indigo-300 font-medium mr-2 animate-pulse">Listening...</span>
      <div className="flex items-center space-x-1 h-6">
        <div className="w-1 h-3 bg-accent-purple rounded-full wave-bar" />
        <div className="w-1 h-5 bg-accent-indigo rounded-full wave-bar" />
        <div className="w-1.5 h-6 bg-accent-blue rounded-full wave-bar" />
        <div className="w-1 h-4 bg-accent-pink rounded-full wave-bar" />
        <div className="w-1 h-2 bg-accent-purple rounded-full wave-bar" />
      </div>
    </div>
  );
};

export default VoiceWaveform;
