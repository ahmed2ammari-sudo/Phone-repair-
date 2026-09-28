import QRCode from 'qrcode';

export interface VariantQrData {
  type: 'DEVICIO_VARIANT';
  variantId: string;
  sku: string;
  timestamp?: number;
}

/**
 * Encodes a product variant into a standard DEVICIO QR code payload.
 */
export function generateVariantQrPayload(variantId: string, sku: string): string {
  const payload: VariantQrData = {
    type: 'DEVICIO_VARIANT',
    variantId,
    sku: sku.trim(),
  };
  return JSON.stringify(payload);
}

/**
 * Generates a high-quality PNG Data URL for a given text payload.
 */
export async function generateQrDataUrl(
  text: string,
  options?: QRCode.QRCodeToDataURLOptions
): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a', // slate-900
      light: '#ffffff',
    },
    ...options,
  });
}

/**
 * Generates an SVG string representation of the QR code.
 */
export async function generateQrSvgString(
  text: string,
  options?: QRCode.QRCodeToStringOptions
): Promise<string> {
  return QRCode.toString(text, {
    type: 'svg',
    margin: 2,
    errorCorrectionLevel: 'M',
    ...options,
  });
}

/**
 * Initiates browser download of the QR code PNG image.
 */
export function downloadQrImage(dataUrl: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Initiates browser download of an SVG file.
 */
export function downloadQrSvg(svgString: string, fileName: string): void {
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.svg') ? fileName : `${fileName}.svg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Plays an audio beep using the browser's Web Audio API for scan feedback.
 */
export function playScanSound(success = true): void {
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = success ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(success ? 880 : 220, ctx.currentTime);
    if (success) {
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.12);
    }

    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.16);

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 300);
  } catch {
    // Audio playback not supported or user gesture required
  }
}
