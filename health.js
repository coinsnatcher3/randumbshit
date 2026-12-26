
export function createHealthSystem({ onDeath, maxHealth = 100 }) {
  let health = maxHealth;
  let dead = false;
  let nextDamageTime = 0;

  const style = document.createElement('style');
  style.textContent = `
    #healthHUD {
      position: fixed;
      right: 34px;
      top: 50%;
      transform: translateY(-50%);
      width: 54px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 9px;
      z-index: 1000;
      pointer-events: none;
      font-family: Arial, sans-serif;
      user-select: none;
    }

    #healthLabel {
      color: white;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 2px;
      text-shadow: 0 0 8px red;
    }

    #healthPercent {
      color: white;
      font-size: 13px;
      font-weight: bold;
      text-shadow: 0 1px 5px black;
    }

    #healthFrame {
      position: relative;
      width: 27px;
      height: 290px;
      padding: 3px;
      background: #160606;
      border: 1px solid rgba(255,100,100,.8);
      box-shadow: 0 0 12px rgba(255,0,0,.3), inset 0 0 8px #000;
      overflow: hidden;
    }

    #healthInner {
      position: absolute;
      inset: 3px;
      overflow: hidden;
      background: #090303;
    }

    #healthFill {
      position: absolute;
      left: 0;
      bottom: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: linear-gradient(
        90deg,
        #a00000,
        #ff1717,
        #c00000,
        #ff2929,
        #850000
      );
      background-size: 200% 100%;
      animation: liquidBody 1s linear infinite;
      transition: height .7s cubic-bezier(.2,.8,.2,1);
      box-shadow: 0 0 22px rgba(255,0,0,.8);
    }

    #healthWave {
      position: absolute;
      top: -9px;
      left: -100%;
      width: 300%;
      height: 19px;
      background: #ff7777;
      border-radius: 42%;
      box-shadow: 0 0 15px #ff2222;
      animation: waveMove .7s ease-in-out infinite;
    }

    #healthWave2 {
      position: absolute;
      top: -6px;
      left: -100%;
      width: 300%;
      height: 15px;
      background: #ff3030;
      border-radius: 45%;
      animation: waveMove2 1s ease-in-out infinite;
    }

    .healthStream {
      position: absolute;
      width: 5px;
      height: 110px;
      background: linear-gradient(
        180deg,
        transparent,
        rgba(255,120,120,.8),
        rgba(255,20,20,.2),
        transparent
      );
      filter: blur(1px);
      animation: streamMove .85s linear infinite;
    }

    .healthStream:nth-child(3) {
      left: 10%;
      height: 120px;
      animation-duration: .8s;
    }

    .healthStream:nth-child(4) {
      left: 45%;
      height: 90px;
      animation-duration: 1.1s;
      animation-delay: -.5s;
    }

    .healthStream:nth-child(5) {
      left: 75%;
      height: 140px;
      animation-duration: .7s;
      animation-delay: -.3s;
    }

    .healthStream:nth-child(6) {
      left: 30%;
      height: 80px;
      animation-duration: 1.3s;
      animation-delay: -.9s;
    }

    .healthStream:nth-child(7) {
      left: 60%;
      height: 100px;
      animation-duration: .9s;
      animation-delay: -.6s;
    }

    #healthFrame.low {
      animation: lowPulse .5s ease-in-out infinite alternate;
    }

    #healthFrame.hit {
      animation: hitShake .25s ease-out;
    }

    @keyframes liquidBody {
      from { background-position: 0% 0; }
      to { background-position: 200% 0; }
    }

    @keyframes waveMove {
      0% { transform: translateX(-15%) translateY(0) rotate(0deg); }
      50% { transform: translateX(15%) translateY(5px) rotate(3deg); }
      100% { transform: translateX(-15%) translateY(0) rotate(0deg); }
    }

    @keyframes waveMove2 {
      0% { transform: translateX(15%) translateY(2px); }
      50% { transform: translateX(-15%) translateY(-4px); }
      100% { transform: translateX(15%) translateY(2px); }
    }

    @keyframes streamMove {
      from {
        transform: translateY(-150px);
        opacity: 0;
      }
      20% { opacity: 1; }
      80% { opacity: .8; }
      to {
        transform: translateY(320px);
        opacity: 0;
      }
    }

    @keyframes lowPulse {
      from { box-shadow: 0 0 5px rgba(255,0,0,.4); }
      to { box-shadow: 0 0 25px rgba(255,0,0,1); }
    }

    @keyframes hitShake {
      0% { transform: translateX(0); }
      25% { transform: translateX(-3px); }
      50% { transform: translateX(3px); }
      75% { transform: translateX(-2px); }
      100% { transform: translateX(0); }
    }
  `;

  document.head.appendChild(style);

  const hud = document.createElement('div');
  hud.id = 'healthHUD';

  const label = document.createElement('div');
  label.id = 'healthLabel';
  label.textContent = 'HEALTH';

  const percent = document.createElement('div');
  percent.id = 'healthPercent';

  const frame = document.createElement('div');
  frame.id = 'healthFrame';

  const inner = document.createElement('div');
  inner.id = 'healthInner';

  const fill = document.createElement('div');
  fill.id = 'healthFill';

  const wave = document.createElement('div');
  wave.id = 'healthWave';

  const wave2 = document.createElement('div');
  wave2.id = 'healthWave2';

  fill.append(wave, wave2);

  for (let i = 0; i < 5; i++) {
    const stream = document.createElement('div');
    stream.className = 'healthStream';
    fill.appendChild(stream);
  }

  inner.appendChild(fill);
  frame.appendChild(inner);
  hud.append(label, percent, frame);
  document.body.appendChild(hud);

  function update() {
    const ratio = health / maxHealth;
    fill.style.height = `${ratio * 100}%`;
    percent.textContent = `${Math.round(ratio * 100)}%`;
    frame.classList.toggle('low', ratio <= .3);
  }

  function damage(amount, cooldown = 700) {
    if (dead || performance.now() < nextDamageTime) return;

    nextDamageTime = performance.now() + cooldown;
    health = 0; // one hit kills bro

    frame.classList.remove('hit');
    void frame.offsetWidth;
    frame.classList.add('hit');

    update();

    if (health <= 0) {
      dead = true;
      onDeath?.();
    }
  }

  function heal(amount) {
    if (dead) return;
    health = Math.min(maxHealth, health + amount);
    update();
  }

  function reset() {
    health = maxHealth;
    dead = false;
    nextDamageTime = 0;
    update();
  }

  update();

  return {
    damage,
    heal,
    reset,
    get health() { return health; },
    get dead() { return dead; }
  };
}