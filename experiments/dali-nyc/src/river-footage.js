const RIVER_FOOTAGE_START = .35;

const RIVER_FOOTAGE_SOURCES = [
  'https://videos.pexels.com/video-files/8491299/8491299-hd_2048_1080_30fps.mp4',
  'https://videos.pexels.com/video-files/8491299/8491299-hd_1366_720_30fps.mp4'
];

function waitForRiverVideo(video, readyEvent, start, timeoutMs) {
  return new Promise((resolve, reject) => {
    const listeners = new AbortController();
    const finish = error => {
      clearTimeout(timer);
      listeners.abort();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error('The East River footage took too long to load.')), timeoutMs);
    const options = { signal: listeners.signal, once: true };
    video.addEventListener(readyEvent, () => finish(), options);
    video.addEventListener('error', () => finish(new Error('The East River footage could not be loaded.')), options);
    try { start(); } catch (error) { finish(error); }
  });
}

function seekRiverFootage(video, time) {
  if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - time) < .002) {
    return Promise.resolve();
  }
  return waitForRiverVideo(video, 'seeked', () => { video.currentTime = time; }, 10000);
}

async function loadRiverFootage() {
  let lastError;
  for (const source of RIVER_FOOTAGE_SOURCES) {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = 'auto';
    try {
      await waitForRiverVideo(video, 'loadeddata', () => { video.src = source; video.load(); }, 14000);
      await seekRiverFootage(video, RIVER_FOOTAGE_START);
      return video;
    } catch (error) {
      lastError = error;
      video.removeAttribute('src');
      video.load();
    }
  }
  throw lastError;
}
