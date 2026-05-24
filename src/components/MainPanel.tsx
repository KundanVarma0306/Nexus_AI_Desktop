import React, { useState, useEffect, useRef } from 'react';
import { Camera, Mic, Send, X, Bot, Trash2, Wifi, WifiOff, Pause, Play, Square } from 'lucide-react';
import { useWebSocket } from '../hooks/useWebSocket';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import VoiceWaveform from './VoiceWaveform';
import AgentTimeline from './AgentTimeline';
import CaptureSourceModal from './CaptureSourceModal';

const MainPanel: React.FC = () => {
  const {
    isConnected,
    messages,
    agentSteps,
    isThinking,
    isGenerating,
    isSpeechActive,
    isSpeechPaused,
    showContinuePrompt,
    sendTextMessage,
    sendAudioMessage,
    pauseSpeech,
    resumeSpeech,
    stopGenerating,
    speakRemaining,
    clearHistory
  } = useWebSocket();

  const { isRecording, startRecording, stopRecording } = useAudioRecorder();

  const [inputMessage, setInputMessage] = useState('');
  const [screenshot, setScreenshot] = useState<{ base64: string; path: string } | null>(null);
  const [showCaptureModal, setShowCaptureModal] = useState(false);
  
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
      setInputMessage('');
    };

    window.addEventListener('voice-transcribed', handleTranscribed);
    return () => {
      window.removeEventListener('voice-transcribed', handleTranscribed);
    };
  }, []);

  const handleSend = () => {
    if (!inputMessage.trim() && !screenshot) return;
    
    sendTextMessage(inputMessage, screenshot?.base64 || null);
    setInputMessage('');
    setScreenshot(null); // Clear screenshot after sending
  };

  const handleCaptureScreen = () => {
    setShowCaptureModal(true);
  };

  const handleMicToggle = () => {
    if (isRecording) {
      stopRecording();
    } else {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      startRecording((base64Audio) => {
        sendAudioMessage(base64Audio);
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

  // Helper to convert raw <br> tags into React <br /> components
  const renderBrTags = (text: string) => {
    if (typeof text !== 'string') return text;
    const parts = text.split(/(<br\s*\/?>)/gi);
    return parts.map((part, idx) => {
      if (part.toLowerCase().match(/^<br\s*\/?>$/)) {
        return <br key={idx} />;
      }
      return part;
    });
  };

  // Helper to render bold, italic, and inline code formatting
  const renderInlineStyles = (text: string) => {
    // Split by inline code: `code`
    const codeParts = text.split(/(`[^`]+`)/g);

    return codeParts.map((part, idx) => {
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code key={idx} className="px-1.5 py-0.5 rounded bg-white/5 border border-white/5 text-indigo-300 text-[10px] font-mono select-text">
            {part.slice(1, -1)}
          </code>
        );
      }

      // Split by bold: **bold**
      const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
      return boldParts.map((subPart, subIdx) => {
        if (subPart.startsWith('**') && subPart.endsWith('**')) {
          return (
            <strong key={subIdx} className="font-semibold text-slate-100 select-text">
              {renderBrTags(subPart.slice(2, -2))}
            </strong>
          );
        }

        // Split by italic: *italic*
        const italicParts = subPart.split(/(\*[^*]+\*)/g);
        return italicParts.map((emPart, emIdx) => {
          if (emPart.startsWith('*') && emPart.endsWith('*')) {
            return (
              <em key={emIdx} className="italic text-slate-300 select-text">
                {renderBrTags(emPart.slice(1, -1))}
              </em>
            );
          }
          return renderBrTags(emPart);
        });
      });
    });
  };

  // Simple Markdown & Code block formatter with Table and List support
  const renderMessageContent = (content: string) => {
    if (!content) return <span className="animate-pulse">Thinking...</span>;

    // First split by code blocks
    const parts = content.split(/(```[\s\S]*?```)/g);

    return parts.map((part, partIdx) => {
      if (part.startsWith('```')) {
        const lines = part.split('\n');
        const language = lines[0].replace('```', '').trim() || 'code';
        const code = lines.slice(1, -1).join('\n');
        
        return (
          <div key={partIdx} className="my-2 select-text no-drag-region rounded-xl border border-white/5 overflow-hidden">
            <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-slate-400 bg-slate-950/40 border-b border-white/5 px-3 py-1 font-mono">
              <span>{language}</span>
            </div>
            <pre className="overflow-x-auto text-[10.5px] text-slate-300 bg-slate-950/60 p-3 font-mono leading-relaxed">
              <code>{code}</code>
            </pre>
          </div>
        );
      }

      // Parse non-code blocks line-by-line with support for tables, lists, and headings
      const lines = part.split('\n');
      const elements: React.ReactNode[] = [];
      let currentTableRows: string[][] = [];
      let isInsideTable = false;

      const flushTable = (key: string | number) => {
        if (currentTableRows.length === 0) return;

        // Check if second row is divider
        const hasDivider = currentTableRows.length > 1 && 
          currentTableRows[1].every(cell => cell.trim().match(/^:?-+:?$/));

        let headers: string[] = [];
        let rows: string[][] = [];

        if (hasDivider) {
          headers = currentTableRows[0];
          rows = currentTableRows.slice(2);
        } else {
          rows = currentTableRows;
        }

        elements.push(
          <div key={`table-${partIdx}-${key}`} className="my-2.5 overflow-x-auto rounded-lg border border-white/5 bg-slate-950/20 select-text no-drag-region">
            <table className="min-w-full divide-y divide-white/5 text-[11px] text-left font-sans">
              {headers.length > 0 && (
                <thead className="bg-white/[0.03] text-slate-400 font-medium">
                  <tr>
                    {headers.map((h, i) => (
                      <th key={i} className="px-3 py-1.5 font-semibold text-slate-300 border-r border-white/5 last:border-r-0">
                        {renderInlineStyles(h.trim())}
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody className="divide-y divide-white/5 text-slate-300">
                {rows.map((row, rowIndex) => (
                  <tr key={rowIndex} className="hover:bg-white/[0.02] transition-colors odd:bg-white/[0.01]">
                    {row.map((cell, cellIndex) => (
                      <td key={cellIndex} className="px-3 py-1.5 whitespace-normal break-words align-top border-r border-white/5 last:border-r-0">
                        {renderInlineStyles(cell.trim())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        currentTableRows = [];
        isInsideTable = false;
      };

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        // Check for table row
        if (trimmed.startsWith('|')) {
          isInsideTable = true;
          // Split by '|' and slice to remove outer empty cells
          const cells = line.split('|').slice(1);
          if (line.endsWith('|')) {
            cells.pop();
          }
          currentTableRows.push(cells);
          continue;
        }

        if (isInsideTable) {
          flushTable(i);
        }

        // Check for empty line
        if (!trimmed) {
          elements.push(<div key={`empty-${partIdx}-${i}`} className="h-1.5" />);
          continue;
        }

        // Horizontal Rule
        if (trimmed === '---' || trimmed === '***' || trimmed === '___') {
          elements.push(
            <hr key={`hr-${partIdx}-${i}`} className="my-3 border-white/5" />
          );
          continue;
        }

        // Headings
        const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)/);
        if (headingMatch) {
          const depth = headingMatch[1].length;
          const text = headingMatch[2];
          let className = "font-sans font-semibold text-slate-100 ";
          if (depth === 1) className += "text-sm font-bold mt-5 mb-2";
          else if (depth === 2) className += "text-[13px] font-semibold mt-4 mb-1.5 border-b border-white/5 pb-0.5";
          else if (depth === 3) className += "text-xs font-bold mt-3 mb-1";
          else className += "text-xs font-semibold mt-2.5 mb-1 text-slate-200";

          const Tag = `h${depth}` as keyof JSX.IntrinsicElements;
          elements.push(
            <Tag key={`h${depth}-${partIdx}-${i}`} className={className}>
              {renderInlineStyles(text)}
            </Tag>
          );
          continue;
        }

        // List item (Bullet)
        const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('* ');
        if (isBullet) {
          const cleanText = trimmed.substring(2);
          elements.push(
            <div key={`bullet-${partIdx}-${i}`} className="flex items-start gap-1.5 ml-2.5 my-0.5 font-sans text-xs text-slate-300">
              <span className="text-slate-500 select-none font-bold mt-0.5">•</span>
              <span className="flex-1 leading-relaxed select-text no-drag-region">{renderInlineStyles(cleanText)}</span>
            </div>
          );
          continue;
        }

        // Numbered List
        const matchNum = trimmed.match(/^(\d+)\.\s(.*)/);
        if (matchNum) {
          const num = matchNum[1];
          const cleanText = matchNum[2];
          elements.push(
            <div key={`num-${partIdx}-${i}`} className="flex items-start gap-1.5 ml-2.5 my-0.5 font-sans text-xs text-slate-300">
              <span className="text-slate-500 select-none font-medium text-[10px] mt-0.5">{num}.</span>
              <span className="flex-1 leading-relaxed select-text no-drag-region">{renderInlineStyles(cleanText)}</span>
            </div>
          );
          continue;
        }

        // Regular paragraph line
        elements.push(
          <p key={`p-${partIdx}-${i}`} className="whitespace-pre-wrap select-text leading-relaxed no-drag-region text-xs text-slate-300 font-sans my-0.5">
            {renderInlineStyles(line)}
          </p>
        );
      }

      if (isInsideTable) {
        flushTable(lines.length);
      }

      return elements;
    });
  };

  return (
    <div className="w-screen h-screen flex flex-col rounded-2xl border border-white/10 glass-panel overflow-hidden shadow-2xl relative">
      {showCaptureModal && (
        <CaptureSourceModal
          onClose={() => setShowCaptureModal(false)}
          onCapture={(result) => {
            setScreenshot(result);
            setShowCaptureModal(false);
          }}
        />
      )}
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
                  <>
                    {renderMessageContent(msg.content)}
                    {msg.id === messages[messages.length - 1]?.id && showContinuePrompt && (
                      <div className="mt-2.5 pt-2.5 border-t border-white/5 flex flex-col gap-2 animate-fade-in no-drag-region">
                        <p className="text-[11px] text-slate-450 italic font-medium flex items-center gap-1">
                          <Bot className="w-3.5 h-3.5 text-accent-purple" />
                          “Would you like me to continue reading the remaining context?”
                        </p>
                        <div className="flex gap-2">
                          <button
                            onClick={speakRemaining}
                            className="px-3 py-1 rounded bg-accent-purple/20 hover:bg-accent-purple/30 text-accent-purple text-xs font-semibold transition-all border border-accent-purple/30 flex items-center gap-1"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Yes, continue reading
                          </button>
                          <button
                            onClick={stopGenerating}
                            className="px-3 py-1 rounded bg-white/5 hover:bg-white/10 text-slate-400 text-xs font-medium transition-all border border-white/5"
                          >
                            No, thank you
                          </button>
                        </div>
                      </div>
                    )}
                  </>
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
            <button
              onClick={() => {
                if (window.electronAPI) {
                  window.electronAPI.openPath(screenshot.path);
                }
              }}
              className="flex items-center gap-2 hover:bg-white/5 p-1 rounded-lg transition-all text-left"
              title="Click to open screenshot"
            >
              <img src={screenshot.base64} alt="Preview" className="w-10 h-10 object-cover rounded-md border border-white/10 cursor-pointer" />
              <span className="text-xs text-slate-400 cursor-pointer">Screenshot attached</span>
            </button>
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

        {isSpeechActive ? (
          isSpeechPaused ? (
            <button
              onClick={resumeSpeech}
              className="p-2.5 rounded-xl bg-emerald-600/80 hover:bg-emerald-600 text-white transition-all border border-emerald-500/30"
              title="Resume speech playback"
            >
              <Play className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              onClick={pauseSpeech}
              className="p-2.5 rounded-xl bg-amber-600/80 hover:bg-amber-600 text-white transition-all border border-amber-500/30"
              title="Pause speech playback"
            >
              <Pause className="w-4 h-4 fill-current" />
            </button>
          )
        ) : (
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
        )}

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
          {isThinking || isGenerating || isSpeechActive ? (
            <button
              onClick={stopGenerating}
              className="absolute right-1.5 p-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-600 text-white transition-all shadow-glow-rose/25 animate-pulse"
              title="Stop response"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={!inputMessage.trim() && !screenshot}
              className="absolute right-1.5 p-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-white transition-all disabled:opacity-40 disabled:hover:bg-indigo-600/80"
              title="Send message"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default MainPanel;
