import React, { useRef } from 'react';
import { Sparkles } from 'lucide-react';

const FloatingBubble: React.FC = () => {
  const isDraggingRef = useRef(false);
  const startCoordsRef = useRef({ x: 0, y: 0 });
  const hasDraggedRef = useRef(false);

  const handleMouseDown = (e: React.MouseEvent) => {
    // Only track left-click
    if (e.button !== 0) return;

    isDraggingRef.current = true;
    hasDraggedRef.current = false;
    startCoordsRef.current = { x: e.screenX, y: e.screenY };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isDraggingRef.current) return;

      const deltaX = moveEvent.screenX - startCoordsRef.current.x;
      const deltaY = moveEvent.screenY - startCoordsRef.current.y;

      // Filter out micro-movements to distinguish clicks from drags
      if (Math.abs(deltaX) > 2 || Math.abs(deltaY) > 2) {
        hasDraggedRef.current = true;
        if (window.electronAPI) {
          window.electronAPI.dragWindow(deltaX, deltaY);
        }
        startCoordsRef.current = { x: moveEvent.screenX, y: moveEvent.screenY };
      }
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleBubbleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    // If the user was dragging the bubble, do not trigger the toggle panels
    if (hasDraggedRef.current) return;

    if (window.electronAPI) {
      window.electronAPI.togglePanel();
    }
  };

  return (
    <div className="w-32 h-32 flex items-center justify-center bg-transparent select-none overflow-visible">
      <button
        onMouseDown={handleMouseDown}
        onClick={handleBubbleClick}
        className="w-14 h-14 rounded-full flex items-center justify-center glass-bubble cursor-grab active:cursor-grabbing active:scale-95 group relative border border-white/10 gpu-accelerated"
        title="Nexus AI (Cmd+Shift+Space)"
      >
        {/* Radial glow layers with GPU acceleration */}
        <div className="premium-glow gpu-accelerated" />
        <div className="premium-glow-outer gpu-accelerated" />
        
        {/* Glow pulsing ring overlay */}
        <div className="absolute -inset-0.5 rounded-full bg-gradient-to-tr from-accent-purple to-accent-blue opacity-25 group-hover:animate-pulse pointer-events-none" />
        
        {/* Icon */}
        <Sparkles className="w-6 h-6 text-indigo-200 group-hover:text-white group-hover:rotate-12 transition-all duration-300 relative z-10" />
      </button>
    </div>
  );
};

export default FloatingBubble;
