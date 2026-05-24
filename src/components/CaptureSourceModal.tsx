import React, { useState, useEffect, useRef } from 'react';
import { X, Monitor, Layout, Crop, ArrowLeft, RefreshCw, Search, Camera } from 'lucide-react';

interface Source {
  id: string;
  name: string;
  thumbnail: string;
  appIcon: string | null;
  type: 'screen' | 'window';
}

interface CaptureSourceModalProps {
  onClose: () => void;
  onCapture: (result: { base64: string; path: string }) => void;
}

const CaptureSourceModal: React.FC<CaptureSourceModalProps> = ({ onClose, onCapture }) => {
  const [sources, setSources] = useState<Source[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'windows' | 'screens'>('windows');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSource, setSelectedSource] = useState<Source | null>(null);
  
  // Cropping State
  const [isCropping, setIsCropping] = useState(false);
  const [cropStart, setCropStart] = useState<{ x: number; y: number } | null>(null);
  const [cropBox, setCropBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });

  const previewImageRef = useRef<HTMLImageElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  const fetchSources = async () => {
    setLoading(true);
    try {
      if (window.electronAPI && window.electronAPI.getScreenSources) {
        const list = await window.electronAPI.getScreenSources();
        setSources(list);
      }
    } catch (err) {
      console.error('Failed to load screen capture sources:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSources();
  }, []);

  // Update preview size when cropping mode is toggled or selected source changes
  useEffect(() => {
    if (previewImageRef.current) {
      const { clientWidth, clientHeight } = previewImageRef.current;
      setPreviewSize({ width: clientWidth, height: clientHeight });
    }
  }, [selectedSource, isCropping]);

  const handleImageLoad = () => {
    if (previewImageRef.current) {
      const { clientWidth, clientHeight } = previewImageRef.current;
      setPreviewSize({ width: clientWidth, height: clientHeight });
    }
  };

  // Drag-to-select Crop Handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isCropping || !previewContainerRef.current) return;
    const rect = previewContainerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const y = Math.max(0, Math.min(e.clientY - rect.top, rect.height));
    
    setCropStart({ x, y });
    setCropBox({ x1: x, y1: y, x2: x, y2: y });
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || !cropStart || !cropBox || !previewContainerRef.current) return;
    const rect = previewContainerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const y = Math.max(0, Math.min(e.clientY - rect.top, rect.height));

    setCropBox({
      x1: cropStart.x,
      y1: cropStart.y,
      x2: x,
      y2: y
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleCapture = async () => {
    if (!selectedSource) return;
    setLoading(true);
    try {
      if (window.electronAPI && window.electronAPI.captureScreenSource) {
        const result = await window.electronAPI.captureScreenSource(selectedSource.id);
        if (result && result.base64) {
          // If cropping is active and a valid bounding box is drawn
          const hasCrop = isCropping && cropBox && 
            Math.abs(cropBox.x2 - cropBox.x1) > 10 && 
            Math.abs(cropBox.y2 - cropBox.y1) > 10;

          if (hasCrop && cropBox) {
            const img = new Image();
            img.src = result.base64;
            img.onload = () => {
              const canvas = document.createElement('canvas');
              const ctx = canvas.getContext('2d');

              const scaleX = img.naturalWidth / previewSize.width;
              const scaleY = img.naturalHeight / previewSize.height;

              const targetX = Math.min(cropBox.x1, cropBox.x2) * scaleX;
              const targetY = Math.min(cropBox.y1, cropBox.y2) * scaleY;
              const targetW = Math.abs(cropBox.x2 - cropBox.x1) * scaleX;
              const targetH = Math.abs(cropBox.y2 - cropBox.y1) * scaleY;

              canvas.width = targetW;
              canvas.height = targetH;

              if (ctx) {
                ctx.drawImage(img, targetX, targetY, targetW, targetH, 0, 0, targetW, targetH);
                const croppedBase64 = canvas.toDataURL('image/png');
                onCapture({ base64: croppedBase64, path: result.path });
              } else {
                onCapture(result as { base64: string; path: string });
              }
            };
          } else {
            onCapture(result as { base64: string; path: string });
          }
        }
      }
    } catch (err) {
      console.error('Failed to capture source:', err);
    } finally {
      setLoading(false);
    }
  };

  const filteredSources = sources.filter(src => {
    const matchesTab = src.type === (activeTab === 'screens' ? 'screen' : 'window');
    const matchesSearch = src.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesTab && matchesSearch;
  });

  const getCropBoxStyles = (): React.CSSProperties => {
    if (!cropBox) return { display: 'none' };
    const left = Math.min(cropBox.x1, cropBox.x2);
    const top = Math.min(cropBox.y1, cropBox.y2);
    const width = Math.abs(cropBox.x2 - cropBox.x1);
    const height = Math.abs(cropBox.y2 - cropBox.y1);
    return {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
      position: 'absolute',
      border: '2px dashed #818cf8',
      backgroundColor: 'rgba(129, 140, 248, 0.25)',
      boxShadow: '0 0 8px rgba(129, 140, 248, 0.5)',
      pointerEvents: 'none',
      borderRadius: '2px',
    };
  };

  return (
    <div className="absolute inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex flex-col p-4 select-none animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
        <div className="flex items-center gap-2">
          {selectedSource && (
            <button
              onClick={() => {
                setSelectedSource(null);
                setIsCropping(false);
                setCropBox(null);
              }}
              className="p-1.5 hover:bg-white/5 rounded-lg text-slate-400 hover:text-slate-100 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <h3 className="text-sm font-bold text-slate-100">
            {selectedSource ? 'Configure Screenshot' : 'Select Capture Window'}
          </h3>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 hover:bg-white/5 rounded-lg text-slate-400 hover:text-slate-100 transition-colors"
        >
          <X className="w-4.5 h-4.5" />
        </button>
      </div>

      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center space-y-3">
          <RefreshCw className="w-6 h-6 text-accent-purple animate-spin" />
          <span className="text-xs text-slate-400 font-medium">Fetching active overlays...</span>
        </div>
      ) : selectedSource ? (
        /* Source Settings / Cropping View */
        <div className="flex-1 flex flex-col space-y-4 overflow-y-auto pr-1">
          <div className="flex items-center justify-between bg-white/5 border border-white/5 p-3 rounded-xl">
            <div className="flex items-center gap-2 overflow-hidden">
              {selectedSource.appIcon ? (
                <img src={selectedSource.appIcon} alt="" className="w-4 h-4 object-contain flex-shrink-0" />
              ) : (
                <Layout className="w-4 h-4 text-indigo-400 flex-shrink-0" />
              )}
              <span className="text-xs font-semibold text-slate-200 truncate">{selectedSource.name}</span>
            </div>
            <button
              onClick={() => {
                setIsCropping(!isCropping);
                setCropBox(null);
              }}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all flex items-center gap-1.5 ${
                isCropping
                  ? 'bg-accent-purple/20 border-accent-purple text-accent-purple'
                  : 'bg-white/5 border-white/10 text-slate-350 hover:bg-white/10'
              }`}
            >
              <Crop className="w-3.5 h-3.5" />
              Crop Region
            </button>
          </div>

          {/* Interactive Capture Frame */}
          <div className="flex-1 flex items-center justify-center bg-slate-950 rounded-2xl border border-white/5 relative overflow-hidden min-h-[220px]">
            <div
              ref={previewContainerRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              className={`relative max-w-full max-h-[300px] overflow-hidden ${
                isCropping ? 'cursor-crosshair' : ''
              }`}
            >
              <img
                ref={previewImageRef}
                src={selectedSource.thumbnail}
                alt="Capture preview"
                className="w-full h-auto max-h-[300px] object-contain pointer-events-none rounded-lg"
                onLoad={handleImageLoad}
              />
              {/* Semi-transparent overlay during crop */}
              {isCropping && (
                <div className="absolute inset-0 bg-black/45 pointer-events-none" />
              )}
              {/* Crop bounding box indicator */}
              {isCropping && cropBox && (
                <div style={getCropBoxStyles()} />
              )}
            </div>
          </div>

          {isCropping && (
            <p className="text-[10px] text-slate-400 italic text-center">
              Click and drag on the preview to select a custom crop region.
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex items-center gap-2 pt-2 border-t border-white/5 mt-auto">
            <button
              onClick={() => {
                setSelectedSource(null);
                setIsCropping(false);
                setCropBox(null);
              }}
              className="flex-1 px-4 py-2 border border-white/5 hover:bg-white/5 text-slate-300 rounded-xl text-xs font-semibold transition-all"
            >
              Cancel
            </button>
            <button
              onClick={handleCapture}
              className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-500/20"
            >
              <Camera className="w-4 h-4" />
              Capture
            </button>
          </div>
        </div>
      ) : (
        /* Source Selector Grid View */
        <div className="flex-1 flex flex-col min-h-0">
          {/* Tabs */}
          <div className="flex bg-slate-950 p-0.5 rounded-xl border border-white/5 mb-3">
            <button
              onClick={() => setActiveTab('windows')}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'windows'
                  ? 'bg-white/5 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layout className="w-3.5 h-3.5" />
              Windows
            </button>
            <button
              onClick={() => setActiveTab('screens')}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'screens'
                  ? 'bg-white/5 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              Screens
            </button>
          </div>

          {/* Search bar */}
          <div className="relative mb-3 flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 pointer-events-none" />
            <input
              type="text"
              placeholder={activeTab === 'windows' ? 'Search active applications...' : 'Filter displays...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-900/60 border border-white/5 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-accent-purple/50 focus:ring-1 focus:ring-accent-purple/30 transition-all"
            />
            <button
              onClick={fetchSources}
              title="Refresh Sources"
              className="absolute right-2 p-1 text-slate-450 hover:text-slate-200 rounded-lg hover:bg-white/5 transition-all"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Grid */}
          <div className="flex-1 overflow-y-auto grid grid-cols-2 gap-3 pr-1 max-h-[380px]">
            {filteredSources.length === 0 ? (
              <div className="col-span-2 py-10 flex flex-col items-center justify-center text-center">
                <Layout className="w-8 h-8 text-slate-600 mb-2" />
                <p className="text-xs text-slate-400">No active sources found.</p>
              </div>
            ) : (
              filteredSources.map((source) => (
                <div
                  key={source.id}
                  onClick={() => setSelectedSource(source)}
                  className="group flex flex-col rounded-xl border border-white/5 bg-white/[0.02] hover:bg-white/[0.05] hover:border-indigo-500/50 cursor-pointer overflow-hidden transition-all shadow-md active:scale-[0.98]"
                >
                  {/* Thumbnail */}
                  <div className="aspect-[16/10] bg-slate-950 relative overflow-hidden flex items-center justify-center border-b border-white/5">
                    <img
                      src={source.thumbnail}
                      alt=""
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  {/* Name and Icon */}
                  <div className="p-2 flex items-center gap-1.5 overflow-hidden">
                    {source.appIcon ? (
                      <img src={source.appIcon} alt="" className="w-3.5 h-3.5 object-contain flex-shrink-0" />
                    ) : (
                      <Layout className="w-3 h-3 text-slate-500 flex-shrink-0" />
                    )}
                    <span className="text-[10px] font-semibold text-slate-350 truncate">
                      {source.name}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default CaptureSourceModal;
