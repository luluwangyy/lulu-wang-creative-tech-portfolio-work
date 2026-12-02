(function () {
  const btn = document.getElementById('audioToggle');
  const audio = document.getElementById('ambientAudio');
  audio.volume = 0.35;
  audio.muted = true;

  function setPlayingUI(isPlaying) {
    btn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
  }

  // The portfolio embed stays silent until this sound button is pressed.
  setPlayingUI(false);
  btn.addEventListener('click', () => {
    if (!audio.paused && !audio.muted) {
      audio.pause();
      audio.muted = true;
      setPlayingUI(false);
    } else {
      audio.muted = false;
      audio.play().then(() => setPlayingUI(true)).catch(() => {
        audio.muted = true;
        setPlayingUI(false);
      });
    }
  });
})();
