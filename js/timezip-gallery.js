(() => {
  const links = [...document.querySelectorAll('[data-excerpt-open]')];
  const dialog = document.querySelector('.timezip-gallery');
  if (!dialog || !links.length) return;
  const image = dialog.querySelector('img');
  const position = dialog.querySelector('[data-excerpt-position]');
  let current = 0;
  let opener;
  function show(index) {
    current = (index + links.length) % links.length;
    image.src = links[current].href;
    image.alt = links[current].querySelector('img').alt;
    position.textContent = `${current + 1} / ${links.length}`;
  }
  links.forEach((link, index) => link.addEventListener('click', event => {
    event.preventDefault();
    opener = link;
    show(index);
    dialog.showModal();
    document.documentElement.classList.add('timezip-gallery-open');
  }));
  dialog.querySelector('[data-excerpt-close]').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-excerpt-prev]').addEventListener('click', () => show(current - 1));
  dialog.querySelector('[data-excerpt-next]').addEventListener('click', () => show(current + 1));
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      show(current + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('timezip-gallery-open');
    opener?.focus();
  });
})();
