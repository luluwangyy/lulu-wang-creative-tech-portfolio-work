const filmPreview = document.querySelector("[data-space-film]");

if (filmPreview) {
  const video = filmPreview.querySelector("video");
  const soundButton = filmPreview.querySelector("[data-space-sound]");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let hoverSound = false;
  let soundChosen = false;

  const playSilently = () => {
    video.muted = true;
    video.play().catch(() => {});
  };

  // Hover can turn sound on if the browser allows it. A tap or click works
  // even when the browser won't let a pointer hover unlock audio.
  video.addEventListener("pointerenter", async (event) => {
    if (event.pointerType !== "mouse" || soundChosen || !video.muted) return;
    if (video.paused && reduceMotion.matches) return;
    hoverSound = true;
    video.muted = false;
    try {
      await video.play();
    } catch {
      if (hoverSound && !soundChosen) playSilently();
    }
  });

  video.addEventListener("pointerleave", () => {
    if (!hoverSound) return;
    hoverSound = false;
    if (!soundChosen) video.muted = true;
  });

  const syncSoundLabel = () => {
    soundButton.textContent = video.muted ? "Play with sound" : "Mute sound";
  };
  video.addEventListener("volumechange", syncSoundLabel);
  soundButton.hidden = false;
  soundButton.addEventListener("click", () => {
    soundChosen = true;
    video.muted = !video.muted;
    if (!video.muted) video.play().catch(() => { video.muted = true; });
  });

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) return;
      if (hoverSound && !soundChosen) video.muted = true;
      hoverSound = false;
      video.pause();
    }).observe(video);
  }
}
