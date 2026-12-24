/**
 * Servicio de escáner de códigos de barras (EAN-13 / EAN-8) usando html5-qrcode
 * con feedback sonoro (Web Audio API) y háptico (navigator.vibrate).
 */

let html5QrInstance = null;
let isScanning = false;
let lastCode = '';
let lastScanTime = 0;

const SCAN_COOLDOWN_MS = 1800;

export function playBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1100, ctx.currentTime);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch {
    // Ignorar si el navegador bloquea audio sin gesto previo
  }
}

export function triggerFeedback() {
  playBeep();
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(100);
  }
}

export async function startScanner(elementId, onDetected, onError) {
  if (isScanning) return;

  if (!window.isSecureContext) {
    onError?.('La cámara requiere HTTPS (abrí la app desde Vercel o localhost).');
    return;
  }

  if (typeof window.Html5Qrcode === 'undefined') {
    onError?.('No se pudo cargar la librería html5-qrcode.');
    return;
  }

  const config = {
    fps: 10,
    qrbox: { width: 260, height: 140 },
    aspectRatio: 1.5,
  };

  const handleSuccess = (decodedText) => {
    const now = Date.now();
    if (decodedText === lastCode && now - lastScanTime < SCAN_COOLDOWN_MS) {
      return;
    }
    lastCode = decodedText;
    lastScanTime = now;
    triggerFeedback();
    onDetected(decodedText);
  };

  try {
    html5QrInstance = new window.Html5Qrcode(elementId, {
      formatsToSupport: [
        window.Html5QrcodeSupportedFormats.EAN_13,
        window.Html5QrcodeSupportedFormats.EAN_8,
      ],
      verbose: false,
    });

    try {
      await html5QrInstance.start(
        { facingMode: 'environment' },
        config,
        handleSuccess,
        () => {}
      );
    } catch {
      const cameras = await window.Html5Qrcode.getCameras();
      if (!cameras || cameras.length === 0) {
        throw new Error('No se detectó ninguna cámara disponible.');
      }
      const fallbackCam = cameras[cameras.length - 1].id;
      await html5QrInstance.start(fallbackCam, config, handleSuccess, () => {});
    }

    isScanning = true;
  } catch (err) {
    isScanning = false;
    onError?.(err?.message || 'No se pudo acceder a la cámara. Verificá los permisos del navegador.');
  }
}

export async function stopScanner() {
  if (!html5QrInstance || !isScanning) return;
  try {
    await html5QrInstance.stop();
    await html5QrInstance.clear();
  } catch {
    // Ignorar si ya estaba detenido
  } finally {
    isScanning = false;
  }
}

export function getScannerState() {
  return isScanning;
}
