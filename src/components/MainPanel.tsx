import React, { useState, useEffect, useRef } from 'react';
import { Camera, Mic, Send, X, Bot, Trash2, Wifi, WifiOff } from 'lucide-react';
import { useWebSocket } from '../hooks/useWebSocket';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import VoiceWaveform from './VoiceWaveform';
import AgentTimeline from './AgentTimeline';

const MainPanel: React.FC = () => {
  const {
    isConnected,
    messages,
    agentSteps,
    isThinking,
    sendTextMessage,
    sendAudioMessage,
    clearHistory
  } = useWebSocket();

  const { isRecording, startRecording, stopRecording } = useAudioRecorder();

  const [inputMessage, setInputMessage] = useState('');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking, agentSteps]);

  // Bind Electron Shortcuts and Triggers
  useEffect(() => {
    if (window.electronAPI) {
      // Toggle microphone on Ctrl+Shift+V
      const unbindVoice = window.electronAPI.onVoiceShortcutTriggered(() => {
        handleMicToggle();
      });

      return () => {
        unbindVoice();
      };
    }
  }, [isRecording]);

  // Listen to transcribed voice events from WebSocket hook
  useEffect(() => {
    const handleTranscribed = (e: Event) => {
      const customEvent = e as CustomEvent<string>;
      setInputMessage(customEvent.detail);
    };

    window.addEventListener('voice-transcribed', handleTranscribed);
    return () => {
      window.removeEventListener('voice-transcribed', handleTranscribed);
    };
  }, []);

  const handleSend = () => {
    if (!inputMessage.trim() && !screenshot) return;
    
    sendTextMessage(inputMessage, screenshot);
    setInputMessage('');
    setScreenshot(null); // Clear screenshot after sending
  };

  const handleCaptureScreen = async () => {
    if (window.electronAPI) {
      const base64 = await window.electronAPI.captureScreen();
      if (base64) {
        setScreenshot(base64);
      }
    }
  };

  const handleMicToggle = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording((text) => {
        setInputMessage(text);
        sendTextMessage(text);
      });
    }
  };


  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSend();
    }
  };

  const handleClose = () => {
    if (window.electronAPI) {
      window.electronAPI.togglePanel();
    }
  };

  // Simple Markdown & Code block formatter
  const renderMessageContent = (content: string) => {
    if (!content) return <span className="animate-pulse">Thinking...</span>;

    // First split by code blocks
    const parts = content.split(/(```[\s\S]*?```)/g);

    return parts.map((part, index) => {
      if (part.startsWith('```')) {
        const lines = part.split('\n');
        const language = lines[0].replace('```', '').trim() || 'code';
        const code = lines.slice(1, -1).join('\n');
        
        return (
          <div key={index} className="my-2 select-text no-drag-region">
            <div className="flex items-center justify-between text-[10px] text-slate-400 bg-slate-900 border-t border-x border-white/5 px-3 py-1.5 rounded-t-md font-mono">
              <span>{language}</span>
            </div>
            <pre className="overflow-x-auto text-xs text-slate-300 bg-slate-950 p-3 rounded-b-md border-b border-x border-white/5 font-mono leading-relaxed">
              <code>{code}</code>
            </pre>
          </div>
        );
      }

      // Parse non-code blocks line-by-line to preserve structure
      const lines = part.split('\n');
      return (
        <div key={index} className="space-y-1 mb-2">
          {lines.map((line, lineIdx) => {
            let processedLine = line;
            
            // Check for Headings
            if (processedLine.startsWith('### ')) {
              return (
                <h3 key={lineIdx} className="text-xs font-bold text-slate-100 mt-2 mb-1">
                  {renderInlineStyles(processedLine.substring(4))}
                </h3>
              );
            }
            if (processedLine.startsWith('## ')) {
              return (
                <h2 key={lineIdx} className="text-sm font-bold text-slate-100 mt-3 mb-1.5 border-b border-white/5 pb-1">
                  {renderInlineStyles(processedLine.substring(3))}
                </h2>
              );
            }
            if (processedLine.startsWith('# ')) {
              return (
                <h1 key={lineIdx} className="text-base font-extrabold text-slate-100 mt-4 mb-2">
                  {renderInlineStyles(processedLine.substring(2))}
                </h1>
              );
            }

            // Check for list items
            const isBullet = processedLine.trim().startsWith('- ') || processedLine.trim().startsWith('* ');
            if (isBullet) {
              const cleanText = processedLine.trim().substring(2);
              return (
                <li key={lineIdx} className="ml-4 list-disc text-slate-300 text-xs select-text no-drag-region">
                  {renderInlineStyles(cleanText)}
                </li>
              );
            }

            // Regular line
            if (!processedLine.trim()) return <div key={lineIdx} className="h-1.5" />;

            return (
              <p key={lineIdx} className="whitespace-pre-wrap select-text leading-relaxed no-drag-region text-xs text-slate-200">
                {renderInlineStyles(processedLine)}
              </p>
            );
          })}
        </div>
      );
    });
  };

  // Helper to render bold, italic, and inline code formatting
  const renderInlineStyles = (text: string) => {
    // Split by inline code: `code`
    const codeParts = text.split(/(`[^`]+`)/g);

    return codeParts.map((part, idx) => {
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code key={idx} className="px-1.5 py-0.5 rounded bg-slate-900 border border-white/10 text-rose-300 text-[10px] font-mono">
            {part.slice(1, -1)}
          </code>
        );
      }

      // Split by bold: **bold**
      const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
      return boldParts.map((subPart, subIdx) => {
        if (subPart.startsWith('**') && subPart.endsWith('**')) {
          return (
            <strong key={subIdx} className="font-semibold text-slate-100">
              {subPart.slice(2, -2)}
            </strong>
          );
        }

        // Split by italic: *italic*
        const italicParts = subPart.split(/(\*[^*]+\*)/g);
        return italicParts.map((emPart, emIdx) => {
          if (emPart.startsWith('*') && emPart.endsWith('*')) {
            return (
              <em key={emIdx} className="italic text-slate-300">
                {emPart.slice(1, -1)}
              </em>
            );
          }
          return emPart;
        });
      });
    });
  };

  return (
    <div className="w-[400px] h-[700px] flex flex-col rounded-2xl border border-white/10 glass-panel overflow-hidden shadow-2xl relative">
      {/* Upper Drag Header */}
      <div className="drag-region h-14 bg-gradient-to-r from-slate-950/80 to-slate-900/80 px-4 flex items-center justify-between border-b border-white/5">
        <div className="flex items-center gap-2">
          <Bot className="w-5 h-5 text-accent-purple" />
          <div>
            <h2 className="text-sm font-bold tracking-tight bg-gradient-to-r from-slate-100 to-indigo-200 bg-clip-text text-transparent">
              Nexus Desktop AI
            </h2>
            <div className="flex items-center gap-1">
              {isConnected ? (
                <>
                  <Wifi className="w-3 h-3 text-accent-emerald" />
                  <span className="text-[10px] text-accent-emerald font-medium">Active Portal</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3 h-3 text-rose-500" />
                  <span className="text-[10px] text-rose-500 font-medium font-medium">Portal Offline</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 no-drag-region">
          <button
            onClick={clearHistory}
            className="p-1.5 hover:bg-white/5 rounded-lg text-slate-400 hover:text-slate-100 transition-colors"
            title="Clear Chat History"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleClose}
            className="p-1.5 hover:bg-white/5 rounded-lg text-slate-400 hover:text-slate-100 transition-colors"
            title="Minimize"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>
      </div>

      {/* Message and Timeline Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center space-y-3 px-6">
            <div className="w-12 h-12 rounded-full bg-accent-purple/10 flex items-center justify-center border border-accent-purple/20 animate-pulse">
              <Bot className="w-6 h-6 text-accent-purple" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-200">System Initialized</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-[240px]">
                Ask me to write code, analyze screenshots, run browser tasks, or transcribe your voice.
              </p>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col max-w-[85%] ${
                msg.sender === 'user' ? 'self-end ml-auto' : 'self-start mr-auto'
              }`}
            >
              {/* User Screenshot Upload Preview inside chat */}
              {msg.screenshot && (
                <div className="mb-1.5 rounded-lg overflow-hidden border border-white/10 self-end max-w-[200px]">
                  <img src={msg.screenshot} alt="Captured screen" className="w-full h-auto object-cover" />
                </div>
              )}

              {/* Chat Bubble Body */}
              <div
                className={`px-3.5 py-2.5 rounded-2xl text-sm ${
                  msg.sender === 'user'
                    ? 'bg-accent-indigo text-slate-100 rounded-tr-none shadow-glow-blue/20'
                    : 'bg-white/5 border border-white/5 text-slate-200 rounded-tl-none'
                }`}
              >
                {msg.sender === 'user' ? (
                  <p className="whitespace-pre-wrap select-text no-drag-region">{msg.content}</p>
                ) : (
                  renderMessageContent(msg.content)
                )}
              </div>
              <span className="text-[9px] text-slate-500 mt-1 px-1 self-end">
                {msg.created_at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          ))
        )}

        {/* Streaming Thinking status */}
        {isThinking && (
          <div className="flex items-center gap-2 text-slate-400 text-xs py-1">
            <div className="flex space-x-1">
              <div className="w-1.5 h-1.5 bg-accent-purple rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
              <div className="w-1.5 h-1.5 bg-accent-indigo rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
              <div className="w-1.5 h-1.5 bg-accent-blue rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
            <span>Nexus AI is thinking...</span>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Floating screenshot preview and microphone status */}
      <div className="px-4 space-y-2">
        <VoiceWaveform isRecording={isRecording} />

        {screenshot && (
          <div className="flex items-center justify-between p-2 rounded-xl bg-white/5 border border-white/10 animate-fade-in">
            <div className="flex items-center gap-2">
              <img src={screenshot} alt="Preview" className="w-10 h-10 object-cover rounded-md border border-white/10" />
              <span className="text-xs text-slate-400">Screenshot attached</span>
            </div>
            <button
              onClick={() => setScreenshot(null)}
              className="p-1 hover:bg-white/10 rounded-full text-slate-400 hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Footer Interface */}
      <div className="p-4 bg-gradient-to-t from-slate-950/90 to-transparent flex items-center gap-2 border-t border-white/5">
        <button
          onClick={handleCaptureScreen}
          className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-all border border-white/5 hover:border-white/10"
          title="Capture active screen"
        >
          <Camera className="w-4 h-4" />
        </button>

        <button
          onClick={handleMicToggle}
          className={`p-2.5 rounded-xl border transition-all ${
            isRecording
              ? 'bg-rose-500 hover:bg-rose-600 text-white border-rose-400'
              : 'bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border-white/5'
          }`}
          title="Voice Command (Cmd+Shift+V)"
        >
          <Mic className="w-4 h-4" />
        </button>

        <div className="flex-1 relative flex items-center">
          <input
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            onKeyDown={handleKeyPress}
            placeholder={isRecording ? 'Listening for command...' : 'Ask Nexus anything...'}
            disabled={isRecording}
            className="w-full bg-slate-900/60 border border-white/5 focus:border-accent-purple/50 focus:ring-1 focus:ring-accent-purple/30 rounded-xl px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none transition-all pr-10"
          />
          <button
            onClick={handleSend}
            disabled={!inputMessage.trim() && !screenshot}
            className="absolute right-1.5 p-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-white transition-all disabled:opacity-40 disabled:hover:bg-indigo-600/80"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default MainPanel;
