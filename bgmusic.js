// Background music: plays bg.mp3 on loop forever.
// Press M to mute or unmute.
const VOLUME = 0.1;

const music = new Audio('bg.mp3');
music.volume = VOLUME;
music.loop = true;

let started = false;

function play() {
  // Browsers only allow sound after a click, so a refusal here is fine
  music.play().catch(() => {});
}

music.addEventListener('error', () => {
  console.warn('bg.mp3 could not be loaded.');
});

document.addEventListener('mousedown', () => {
  started = true;
  if (music.paused) play();
});

document.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !e.repeat) music.muted = !music.muted;
});