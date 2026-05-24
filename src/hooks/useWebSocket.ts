import { useState, useEffect, useRef, useCallback } from 'react';

export interface Message {
  id: string;
  sender: 'user' | 'assistant' | 'system';
  content: string;
  screenshot?: string;
  created_at: Date;
}

export interface AgentStep {
  id: string;
  agentName: string;
  status: 'running' | 'completed' | 'failed';
  message: string;
  timestamp: Date;
}

export const useWebSocket = (serverUrl: string = 'ws://localhost:3001') => {
  const [isConnected, setIsConnected] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [agentSteps, setAgentSteps] = useState<AgentStep[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeechActive, setIsSpeechActive] = useState(false);
  const [isSpeechPaused, setIsSpeechPaused] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showContinuePrompt, setShowContinuePrompt] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const shouldSpeakRef = useRef(false);
  const currentAssistantMessageRef = useRef('');
  const spokenCharIndexRef = useRef(0);
  const spokenSentencesCountRef = useRef(0);
  const askedContinueRef = useRef(false);

  useEffect(() => {
    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setIsSpeechActive(false);
      setIsSpeechPaused(false);
    };
  }, []);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    console.log('Connecting to WebSocket server...');
    const ws = new WebSocket(serverUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('WebSocket connected.');
      setIsConnected(true);
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
    };

    ws.onclose = () => {
      console.log('WebSocket disconnected. Reconnecting in 3s...');
      setIsConnected(false);
      setIsThinking(false);
      reconnectTimeoutRef.current = setTimeout(() => {
        connect();
      }, 3000);
    };

    ws.onerror = (err) => {
      console.error('WebSocket error:', err);
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        
        switch (data.type) {
          case 'connection_success':
            console.log('Server verified connection:', data.message);
            break;

          case 'message_start':
            currentAssistantMessageRef.current = '';
            spokenCharIndexRef.current = 0;
            spokenSentencesCountRef.current = 0;
            askedContinueRef.current = false;
            setShowContinuePrompt(false);
            setMessages((prev) => [
              ...prev,
              {
                id: data.messageId,
                sender: 'assistant',
                content: '',
                created_at: new Date(),
              },
            ]);
            setIsThinking(true);
            setIsGenerating(true);
            break;

          case 'token':
            currentAssistantMessageRef.current += data.token;
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === data.messageId
                  ? { ...msg, content: msg.content + data.token }
                  : msg
              )
            );
            setIsThinking(false);

            if (shouldSpeakRef.current) {
              const fullText = currentAssistantMessageRef.current;
              let newText = fullText.substring(spokenCharIndexRef.current);
              
              // Match completed sentences
              let match;
              while ((match = newText.match(/[^.!?\n]+[.!?\n]+/)) !== null) {
                const sentence = match[0];
                const sentenceLen = sentence.length;
                
                // While streaming, allow speaking up to 3 sentences before pausing to wait for end
                if (spokenSentencesCountRef.current >= 3) {
                  break;
                }
                
                spokenCharIndexRef.current += sentenceLen;
                speakSentence(sentence);
                spokenSentencesCountRef.current++;
                
                newText = fullText.substring(spokenCharIndexRef.current);
              }
            }
            break;

          case 'message_end':
            setIsThinking(false);
            setIsGenerating(false);
            if (shouldSpeakRef.current) {
              const fullText = currentAssistantMessageRef.current;
              
              // Get all sentences in the entire message
              const allSentences = fullText.match(/[^.!?\n]+[.!?\n]+/g) || [fullText];
              
              // Total character length
              const totalLength = fullText.length;
              
              // Decide if this is a short/medium response that should be spoken without interruptions
              const isShortOrMedium = allSentences.length <= 4 || totalLength <= 350;
              
              if (isShortOrMedium) {
                // Speak everything remaining in one go without interruptions
                const remainingText = fullText.substring(spokenCharIndexRef.current).trim();
                if (remainingText) {
                  const remainingSentences = remainingText.match(/[^.!?\n]+[.!?\n]+/g) || [remainingText];
                  for (const s of remainingSentences) {
                    speakSentence(s);
                    spokenCharIndexRef.current += s.length;
                    spokenSentencesCountRef.current++;
                  }
                }
                shouldSpeakRef.current = false;
              } else {
                // Long response. Speak up to 2 sentences as a standard checkpoint.
                let newText = fullText.substring(spokenCharIndexRef.current);
                let match;
                
                while ((match = newText.match(/[^.!?\n]+[.!?\n]+/)) !== null) {
                  const sentence = match[0];
                  const sentenceLen = sentence.length;
                  
                  if (spokenSentencesCountRef.current >= 2) {
                    break;
                  }
                  
                  spokenCharIndexRef.current += sentenceLen;
                  speakSentence(sentence);
                  spokenSentencesCountRef.current++;
                  
                  newText = fullText.substring(spokenCharIndexRef.current);
                }
                
                // Check if remaining content is long/detailed enough to justify a pause.
                const remainingText = fullText.substring(spokenCharIndexRef.current).trim();
                const remainingSentences = remainingText.match(/[^.!?\n]+[.!?\n]+/g) || [];
                
                if (remainingText.length > 0) {
                  // If remaining content is very short (e.g. <= 1 sentence or <= 120 chars), speak it.
                  if (remainingSentences.length <= 1 || remainingText.length <= 120) {
                    for (const s of remainingSentences) {
                      speakSentence(s);
                      spokenCharIndexRef.current += s.length;
                      spokenSentencesCountRef.current++;
                    }
                    shouldSpeakRef.current = false;
                  } else if (!askedContinueRef.current) {
                    // Pause and present the continuation query banner
                    askedContinueRef.current = true;
                    speakSentence("Would you like me to continue reading the remaining context?");
                    setShowContinuePrompt(true);
                    shouldSpeakRef.current = false;
                  }
                } else {
                  shouldSpeakRef.current = false;
                }
              }
            }
            break;

          case 'agent_status':
            setAgentSteps((prev) => {
              const existingIdx = prev.findIndex((step) => step.id === data.stepId);
              if (existingIdx >= 0) {
                return prev.map((step) =>
                  step.id === data.stepId
                    ? { ...step, status: data.status, message: data.message, timestamp: new Date() }
                    : step
                );
              } else {
                return [
                  ...prev,
                  {
                    id: data.stepId,
                    agentName: data.agentName,
                    status: data.status,
                    message: data.message,
                    timestamp: new Date(),
                  },
                ];
              }
            });
            break;

          case 'voice_transcription':
            shouldSpeakRef.current = true;
            // Prepend transcription as a user message locally
            const voiceUserMsgId = Math.random().toString(36).substring(7);
            setMessages((prev) => [
              ...prev,
              {
                id: voiceUserMsgId,
                sender: 'user',
                content: data.text,
                created_at: new Date(),
              },
            ]);
            setIsThinking(true);
            setAgentSteps([]); // Clear previous agent timeline
            
            const eventTranscribed = new CustomEvent('voice-transcribed', { detail: data.text });
            window.dispatchEvent(eventTranscribed);
            break;

          default:
            console.log('Unknown WebSocket event:', data);
        }
      } catch (err) {
        console.error('Error parsing WebSocket message:', err);
      }
    };
  }, [serverUrl]);

  useEffect(() => {
    connect();
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [connect]);

  const speakSentence = useCallback((text: string) => {
    if ('speechSynthesis' in window) {
      // Clean markdown characters out of the sentence
      const cleanText = text
        .replace(/```[\s\S]*?```/g, '') // remove code blocks
        .replace(/`([^`]+)`/g, '$1') // remove inline code backticks
        .replace(/\*\*([^*]+)\*\*/g, '$1') // remove bold asterisks
        .replace(/\*([^*]+)\*/g, '$1') // remove italic asterisks
        .replace(/[-*#|]/g, '') // remove list/header/table symbols
        .replace(/\s+/g, ' ') // clean up whitespace
        .trim();

      if (!cleanText) return;

      const utterance = new SpeechSynthesisUtterance(cleanText);
      
      utterance.onstart = () => {
        setIsSpeechActive(true);
        setIsSpeechPaused(false);
      };
      utterance.onend = () => {
        setTimeout(() => {
          if (!window.speechSynthesis.speaking) {
            setIsSpeechActive(false);
            setIsSpeechPaused(false);
          }
        }, 50);
      };
      utterance.onerror = () => {
        setTimeout(() => {
          if (!window.speechSynthesis.speaking) {
            setIsSpeechActive(false);
            setIsSpeechPaused(false);
          }
        }, 50);
      };
      utterance.onpause = () => {
        setIsSpeechPaused(true);
      };
      utterance.onresume = () => {
        setIsSpeechPaused(false);
      };

      const voices = window.speechSynthesis.getVoices();
      const preferredVoice = voices.find(
        (v) => v.lang.startsWith('en') && (v.name.includes('Samantha') || v.name.includes('Google') || v.name.includes('Natural'))
      ) || voices.find((v) => v.lang.startsWith('en'));
      
      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      
      window.speechSynthesis.speak(utterance);
    }
  }, []);

  const pauseSpeech = useCallback(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.pause();
      setIsSpeechPaused(true);
    }
  }, []);

  const resumeSpeech = useCallback(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.resume();
      setIsSpeechPaused(false);
    }
  }, []);

  const sendTextMessage = useCallback((text: string, base64Image?: string | null) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      console.error('WebSocket is not open.');
      return;
    }

    shouldSpeakRef.current = false;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeechActive(false);
    setIsSpeechPaused(false);

    const messageId = Math.random().toString(36).substring(7);
    
    // Add user message locally
    setMessages((prev) => [
      ...prev,
      {
        id: messageId,
        sender: 'user',
        content: text,
        screenshot: base64Image || undefined,
        created_at: new Date(),
      },
    ]);
    
    setIsThinking(true);
    setIsGenerating(true);
    setAgentSteps([]); // Clear previous agent timeline

    wsRef.current.send(
      JSON.stringify({
        type: 'user_message',
        text,
        screenshot: base64Image || null,
        clientTime: new Date().toISOString(),
        clientTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      })
    );
  }, []);

  const sendAudioMessage = useCallback((base64Audio: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      console.error('WebSocket is not open.');
      return;
    }

    setIsThinking(true);
    setIsGenerating(true);
    wsRef.current.send(
      JSON.stringify({
        type: 'voice_audio',
        audio: base64Audio,
        clientTime: new Date().toISOString(),
        clientTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      })
    );
  }, []);

  const stopGenerating = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'abort_generation' }));
    }
    setIsThinking(false);
    setIsGenerating(false);
    setShowContinuePrompt(false);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeechActive(false);
    setIsSpeechPaused(false);
  }, []);

  const speakRemaining = useCallback(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setShowContinuePrompt(false);

      // Disable limit by setting count to a highly negative value
      spokenSentencesCountRef.current = -999999;
      shouldSpeakRef.current = true;
      askedContinueRef.current = true;

      const fullText = currentAssistantMessageRef.current;
      const remainingText = fullText.substring(spokenCharIndexRef.current).trim();

      if (remainingText) {
        const sentences = remainingText.match(/[^.!?\n]+[.!?\n]+/g) || [remainingText];
        for (const s of sentences) {
          speakSentence(s);
          spokenCharIndexRef.current += s.length;
        }
      }
    }
  }, [speakSentence]);

  return {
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
    clearHistory: () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setIsSpeechActive(false);
      setIsSpeechPaused(false);
      setIsGenerating(false);
      setShowContinuePrompt(false);
      setMessages([]);
      setAgentSteps([]);
    }
  };
};
