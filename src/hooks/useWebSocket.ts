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
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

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
            break;

          case 'token':
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === data.messageId
                  ? { ...msg, content: msg.content + data.token }
                  : msg
              )
            );
            setIsThinking(false);
            break;

          case 'message_end':
            setIsThinking(false);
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
            // Prepend transcription as a user message or set current query
            // Let the MainPanel handle this by dispatching a custom event or callback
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

  const sendTextMessage = useCallback((text: string, base64Image?: string | null) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      console.error('WebSocket is not open.');
      return;
    }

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
    setAgentSteps([]); // Clear previous agent timeline

    wsRef.current.send(
      JSON.stringify({
        type: 'user_message',
        text,
        screenshot: base64Image || null,
      })
    );
  }, []);

  const sendAudioMessage = useCallback((base64Audio: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      console.error('WebSocket is not open.');
      return;
    }

    setIsThinking(true);
    wsRef.current.send(
      JSON.stringify({
        type: 'voice_audio',
        audio: base64Audio,
      })
    );
  }, []);

  return {
    isConnected,
    messages,
    agentSteps,
    isThinking,
    sendTextMessage,
    sendAudioMessage,
    clearHistory: () => {
      setMessages([]);
      setAgentSteps([]);
    }
  };
};
