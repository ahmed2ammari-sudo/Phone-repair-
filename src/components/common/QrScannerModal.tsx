import { useEffect, useRef, useState, useCallback, type ChangeEvent, type FormEvent } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { X, Camera, Image as ImageIcon, Volume2, VolumeX, RefreshCw, AlertTriangle, CheckCircle, Keyboard } from 'lucide-react';
import { playScanSound } from '../../services/qrCodeService';

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (scannedText: string) => void;
  title?: string;
  description?: string;
  allowContinuous?: boolean;
}

export default function QrScannerModal({
  isOpen,
  onClose,
  onScan,
  title = 'Scanner un QR Code',
  description = 'Pointez la caméra vers le QR Code de la pièce ou du produit',
  allowContinuous = false,
}: QrScannerModalProps) {
  const [activeTab, setActiveTab] = useState<'camera' | 'file' | 'manual'>('camera');
  const [isScanning, setIsScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [continuousMode, setContinuousMode] = useState(false);
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [availableCameras, setAvailableCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');

  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const scannerContainerId = 'devicio-qr-reader-viewport';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isStoppingRef = useRef(false);

  // Stop current active scanner
  const stopScanner = useCallback(async () => {
    if (isStoppingRef.current) return;
    if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
      try {
        isStoppingRef.current = true;
        await html5QrCodeRef.current.stop();
        await html5QrCodeRef.current.clear();
      } catch (err) {
        console.warn('Error stopping QR scanner:', err);
      } finally {
        isStoppingRef.current = false;
        setIsScanning(false);
      }
    }
  }, []);

  const handleScanSuccess = useCallback((decodedText: string) => {
    const trimmed = decodedText.trim();
    if (!trimmed) return;

    if (soundEnabled) {
      playScanSound(true);
    }

    setLastScanned(trimmed);
    onScan(trimmed);

    if (!continuousMode) {
      stopScanner().then(() => {
        onClose();
      });
    }
  }, [soundEnabled, onScan, continuousMode, stopScanner, onClose]);

  // Start camera
  const startCamera = useCallback(async (cameraIdToUse?: string) => {
    try {
      setCameraError(null);
      await stopScanner();

      // Ensure viewport element exists
      const element = document.getElementById(scannerContainerId);
      if (!element) return;

      if (!html5QrCodeRef.current) {
        html5QrCodeRef.current = new Html5Qrcode(scannerContainerId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.EAN_13,
          ],
          verbose: false,
        });
      }

      // Check available cameras if not yet queried
      try {
        const devices = await Html5Qrcode.getCameras();
        if (devices && devices.length > 0) {
          setAvailableCameras(devices.map(d => ({ id: d.id, label: d.label || `Caméra ${d.id}` })));
        }
      } catch {
        // May fail if permissions not granted yet
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError("La caméra n'est pas prise en charge dans ce navigateur. Utilisez la saisie manuelle ou l'import d'image.");
        setIsScanning(false);
        return;
      }

      if (navigator.permissions && navigator.permissions.query) {
        try {
          const perm = await navigator.permissions.query({ name: 'camera' as any });
          if (perm.state === 'denied') {
            setCameraError("Accès à la caméra refusé dans le navigateur. Utilisez la saisie manuelle ou l'import d'image.");
            setIsScanning(false);
            return;
          }
        } catch {
          // Permissions query not supported for camera in some browsers
        }
      }

      const cameraConfig = cameraIdToUse
        ? { deviceId: { exact: cameraIdToUse } }
        : { facingMode: 'environment' };

      const qrConfig = {
        fps: 15,
        qrbox: { width: 250, height: 250 },
        aspectRatio: 1.0,
      };

      await html5QrCodeRef.current.start(
        cameraConfig,
        qrConfig,
        (decodedText) => {
          handleScanSuccess(decodedText);
        },
        () => {
          // Frame scan error / no QR detected yet, ignore
        }
      );

      setIsScanning(true);
    } catch (err: any) {
      console.warn('Camera start error (handled):', err?.message || err);
      setIsScanning(false);
      let msg = 'Impossible d\'accéder à la caméra.';
      if (err?.name === 'NotAllowedError' || err?.message?.includes('Permission') || err?.message?.includes('denied')) {
        msg = 'Accès à la caméra refusé ou non disponible. Vous pouvez saisir le code manuellement ou importer une image.';
      } else if (err?.name === 'NotFoundError' || err?.message?.includes('not found')) {
        msg = 'Aucune caméra détectée sur cet appareil. Utilisez la saisie manuelle.';
      } else if (err?.name === 'NotReadableError' || err?.message?.includes('in use')) {
        msg = 'La caméra est déjà utilisée par une autre application.';
      }
      setCameraError(msg);
    }
  }, [stopScanner, handleScanSuccess]);

  // Handle modal open/close lifecycle
  useEffect(() => {
    if (isOpen) {
      setLastScanned(null);
      setCameraError(null);
      setManualInput('');
      if (activeTab === 'camera') {
        // Small delay to ensure modal DOM is mounted
        const timer = setTimeout(() => {
          startCamera(selectedCameraId || undefined);
        }, 150);
        return () => clearTimeout(timer);
      }
    } else {
      stopScanner();
    }
  }, [isOpen, activeTab, selectedCameraId, startCamera, stopScanner]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, [stopScanner]);

  // File upload scan
  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setCameraError(null);
      if (!html5QrCodeRef.current) {
        html5QrCodeRef.current = new Html5Qrcode(scannerContainerId, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE, Html5QrcodeSupportedFormats.CODE_128],
          verbose: false,
        });
      }
      const decodedResult = await html5QrCodeRef.current.scanFile(file, true);
      if (decodedResult) {
        handleScanSuccess(decodedResult);
      }
    } catch (err) {
      console.warn('File QR decode failed:', err);
      setCameraError('Aucun QR code valide détecté dans cette image.');
      if (soundEnabled) playScanSound(false);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    handleScanSuccess(manualInput.trim());
    setManualInput('');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{description}</p>
          </div>
          <button
            onClick={() => {
              stopScanner().then(() => onClose());
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 bg-white px-4 pt-2 gap-2 text-sm font-medium">
          <button
            type="button"
            onClick={() => {
              setActiveTab('camera');
            }}
            className={`pb-2.5 px-3 border-b-2 flex items-center gap-1.5 transition-colors ${
              activeTab === 'camera'
                ? 'border-indigo-600 text-indigo-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Camera className="w-4 h-4" />
            Caméra
          </button>

          <button
            type="button"
            onClick={() => {
              stopScanner();
              setActiveTab('file');
            }}
            className={`pb-2.5 px-3 border-b-2 flex items-center gap-1.5 transition-colors ${
              activeTab === 'file'
                ? 'border-indigo-600 text-indigo-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            Fichier image
          </button>

          <button
            type="button"
            onClick={() => {
              stopScanner();
              setActiveTab('manual');
            }}
            className={`pb-2.5 px-3 border-b-2 flex items-center gap-1.5 transition-colors ${
              activeTab === 'manual'
                ? 'border-indigo-600 text-indigo-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Keyboard className="w-4 h-4" />
            Saisie manuelle
          </button>
        </div>

        {/* Body Content */}
        <div className="p-5 overflow-y-auto space-y-4">
          
          {/* Notification / Flash message */}
          {lastScanned && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2.5 text-emerald-800 text-sm">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="flex-1 truncate">
                <span className="font-semibold">Code scanné : </span>
                <span className="font-mono text-xs bg-emerald-100/70 px-1.5 py-0.5 rounded">{lastScanned}</span>
              </div>
            </div>
          )}

          {cameraError && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-amber-900 text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold text-amber-950">Option caméra indisponible</p>
                <p className="text-xs mt-0.5 text-amber-800">{cameraError}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      stopScanner();
                      setActiveTab('manual');
                    }}
                    className="text-xs font-medium bg-white text-slate-700 border border-slate-300 px-2.5 py-1 rounded shadow-xs hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
                  >
                    <Keyboard className="w-3.5 h-3.5 text-indigo-600" /> Saisie manuelle du SKU
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopScanner();
                      setActiveTab('file');
                    }}
                    className="text-xs font-medium bg-white text-slate-700 border border-slate-300 px-2.5 py-1 rounded shadow-xs hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-indigo-600" /> Importer une image
                  </button>
                  {activeTab === 'camera' && (
                    <button
                      type="button"
                      onClick={() => startCamera(selectedCameraId || undefined)}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 py-1 px-1.5"
                    >
                      <RefreshCw className="w-3 h-3" /> Réessayer la caméra
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: CAMERA */}
          {activeTab === 'camera' && (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-slate-900 border border-slate-800 shadow-inner flex items-center justify-center min-h-[280px]">
                {/* HTML5 QR Code Mount Element */}
                <div
                  id={scannerContainerId}
                  className="w-full h-full min-h-[280px] [&_video]:rounded-xl [&_video]:object-cover"
                />

                {/* Target Reticle Overlay */}
                {isScanning && (
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="relative w-48 h-48 border-2 border-indigo-500/80 rounded-2xl shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]">
                      <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-indigo-400 -mt-1 -ml-1 rounded-tl-sm" />
                      <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-indigo-400 -mt-1 -mr-1 rounded-tr-sm" />
                      <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-indigo-400 -mb-1 -ml-1 rounded-bl-sm" />
                      <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-indigo-400 -mb-1 -mr-1 rounded-br-sm" />
                      <div className="absolute inset-x-2 top-1/2 h-0.5 bg-indigo-500/70 shadow-sm animate-pulse" />
                    </div>
                  </div>
                )}
              </div>

              {/* Controls bar below camera */}
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                {availableCameras.length > 1 ? (
                  <div className="flex items-center gap-1.5">
                    <label className="text-slate-500 font-medium">Caméra :</label>
                    <select
                      value={selectedCameraId}
                      onChange={(e) => {
                        const newId = e.target.value;
                        setSelectedCameraId(newId);
                        startCamera(newId);
                      }}
                      className="border border-slate-300 rounded px-2 py-1 bg-white text-xs text-slate-800"
                    >
                      {availableCameras.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <span className="text-slate-400">Positionnez le QR code au centre</span>
                )}

                <div className="flex items-center gap-3 ml-auto">
                  <button
                    type="button"
                    onClick={() => setSoundEnabled(!soundEnabled)}
                    className="flex items-center gap-1 text-slate-600 hover:text-slate-900 transition-colors p-1"
                    title={soundEnabled ? 'Désactiver le bip' : 'Activer le bip'}
                  >
                    {soundEnabled ? <Volume2 className="w-4 h-4 text-indigo-600" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                    <span>Bip</span>
                  </button>

                  {allowContinuous && (
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={continuousMode}
                        onChange={(e) => setContinuousMode(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Scan continu</span>
                    </label>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: FILE UPLOAD */}
          {activeTab === 'file' && (
            <div className="space-y-4 py-2">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-indigo-500 rounded-xl p-8 text-center cursor-pointer transition-colors bg-slate-50 hover:bg-indigo-50/30 flex flex-col items-center justify-center gap-3"
              >
                <div className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600">
                  <ImageIcon className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    Cliquez ou déposez une image ici
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Prend en charge PNG, JPG, WebP contenant un QR code
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
            </div>
          )}

          {/* TAB: MANUAL INPUT */}
          {activeTab === 'manual' && (
            <form onSubmit={handleManualSubmit} className="space-y-4 py-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Code SKU ou données QR Code
                </label>
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Ex: IP13-SCR-OLED ou identifiant..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  autoFocus
                />
                <p className="text-xs text-slate-500 mt-1">
                  Idéal pour scanner avec une douchette USB ou coller une référence.
                </p>
              </div>

              <button
                type="submit"
                disabled={!manualInput.trim()}
                className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold py-2.5 rounded-lg text-sm transition-colors shadow-sm"
              >
                Valider et sélectionner
              </button>
            </form>
          )}

        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <span className="text-xs text-slate-500">
            Compatible avec douchettes et caméras mobiles
          </span>
          <button
            type="button"
            onClick={() => {
              stopScanner().then(() => onClose());
            }}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 border border-slate-300 rounded-lg bg-white hover:bg-slate-100 transition-colors"
          >
            Fermer
          </button>
        </div>

      </div>
    </div>
  );
}
