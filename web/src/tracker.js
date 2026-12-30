import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const base = new URL('./mp/', document.baseURI).href.replace(/\/$/, '');

/** Without a real graphics chip the browser imitates one, which is slower than using the processor. */
function hasGraphicsChip() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return !/swiftshader|llvmpipe|software|basic render/i.test(name);
}

/** Loads the hand model. Uses the graphics chip when it can, otherwise the processor. */
export async function createTracker(confidence = 0.35) {
  const files = await FilesetResolver.forVisionTasks(base);
  const make = (delegate) =>
    HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${base}/hand_landmarker.task`, delegate },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: confidence,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.4,
    });
  let model;
  try {
    model = await make(hasGraphicsChip() ? 'GPU' : 'CPU');
  } catch (e) {
    console.warn('GPU tracking unavailable, using CPU', e);
    model = await make('CPU');
  }
  return {
    detect(video, t) {
      const r = model.detectForVideo(video, t);
      return r.landmarks.map((landmarks, i) => ({ landmarks, world: r.worldLandmarks[i] }));
    },
  };
}

export async function openCamera(video, deviceId) {
  const size = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } };
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: deviceId ? { ...size, deviceId: { exact: deviceId } } : { ...size, facingMode: 'user' },
  });
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = stream;
  await video.play();
  return stream;
}
