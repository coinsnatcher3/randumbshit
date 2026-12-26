// The text message box at the top left, with the guy talking next to it.
// Uses guy.png, guytalk.png and talk.mp3.
export function createGuyTalk({ controls, getPlace = () => '' }) {
  const style = document.createElement('style');
  style.textContent = `
    #dialogue {
      position: fixed;
      top: 62px; /* just under the timer */
      left: 18px;
      z-index: 10;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      pointer-events: none;
    }
    #dialogue[hidden] { display: none; }
    #dialogueText {
      width: min(300px, 30vw);
      min-height: 100px;
      padding: 12px 14px;
      font: 18px/1.4 monospace;
      color: #fff;
      background: rgba(0, 0, 0, 0.75);
      border: 2px solid #fff;
    }
    #dialogueFace {
      width: 130px;
      height: 130px;
      object-fit: contain;
      background: #000;
      border: 2px solid #fff;
    }
  `;
  document.head.appendChild(style);

  const box = document.createElement('div');
  box.id = 'dialogue';
  box.hidden = true;
  const text = document.createElement('div');
  text.id = 'dialogueText';
  const face = document.createElement('img');
  face.id = 'dialogueFace';
  face.alt = '';
  face.src = 'guy.png';
  box.append(text, face);
  document.body.appendChild(box);

  const talkImage = new Image();
  talkImage.src = 'guytalk.png'; // loaded early so the mouth doesn't flicker

  // A few copies of the blip, so quick letters don't cut each other off
  const blips = Array.from({ length: 6 }, () => new Audio('talk.mp3'));
  let nextBlip = 0;
  function playBlip() {
    const blip = blips[nextBlip++ % blips.length];
    blip.currentTime = 0;
    blip.play()?.catch(() => {});
  }

  let timer = 0;
  let mouth = 0;

  // Types the message one letter at a time
  function say(message) {
    const place = getPlace(); // the box closes if you leave this map
    let shown = 0;
    let after = 0; // ms since the message finished
    clearTimeout(timer);
    box.hidden = false;
    text.textContent = '';

    function typeNext() {
      if (getPlace() !== place) { box.hidden = true; return; }
      if (!controls.isLocked) { timer = setTimeout(typeNext, 200); return; } // paused

      if (shown < message.length) {
        const letter = message[shown++];
        text.textContent = message.slice(0, shown);
        // mouth open for each blip, shut again in the gap before the next one
        clearTimeout(mouth);
        if (/[a-z0-9]/i.test(letter)) {
          playBlip();
          face.src = 'guytalk.png';
          mouth = setTimeout(() => { face.src = 'guy.png'; }, 45);
        } else {
          face.src = 'guy.png';
        }
        const pause = '.!?'.includes(letter) ? 350 : letter === ',' ? 180 : 85;
        timer = setTimeout(typeNext, pause);
        return;
      }

      face.src = 'guy.png';
      after += 200;
      if (after < 5000) timer = setTimeout(typeNext, 200);
      else box.hidden = true;
    }
    typeNext();
  }

  return { say };
}