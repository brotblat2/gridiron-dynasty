const movementKeys = {
  w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
};
const throwKeys = { q: 'bullet', t: 'touch', e: 'lob' };
const moveKeys = { j: 'juke', x: 'spin', c: 'truck', b: 'stiff', v: 'dive', z: 'slide' };
const defenseKeys = { f: 'switchPlayer', r: 'intercept', g: 'shed' };
export const playPulses = ['snap', 'tackle', 'switchPlayer', 'intercept', 'shed', 'kick', 'centerAim', 'callForPass', 'block', 'pumpFake', 'hitStick', 'possessionCatch', 'racCatch'];

const button = (command, label, style = '') =>
  `<button type="button" class="gd-action ${style}" data-command="${command}">${label}</button>`;

export function joystickVector(dx, dy, radius) {
  const length = Math.hypot(dx, dy);
  const deadZone = radius * .08;
  if (length <= deadZone) return { x:0, y:0 };
  const speed = Math.min(1, (length - deadZone) / (radius - deadZone));
  return { x:dx / length * speed, y:dy / length * speed };
}

export function passGesture(dx, dy, selectedType) {
  if (Math.abs(dy) < 20 || Math.abs(dx) > Math.abs(dy)) return selectedType;
  return dy < 0 ? 'lob' : 'bullet';
}

export function controlMode({ phase, liveOffense, isOffense, isCarrier, passReady, passInFlight }) {
  if (phase === 'kick') return 'kick';
  if (phase === 'presnap') return isOffense ? 'snap' : 'defense-ready';
  if (phase === 'dead') return 'continue';
  if (phase !== 'live') return '';
  if (!liveOffense) return 'defense';
  if (isCarrier) return 'run';
  if (passReady) return 'pass';
  if (passInFlight) return 'catch';
  return 'developing';
}

export function primaryCommand(mode, defenseAction = 'tackle') {
  return ({
    snap:'snap', 'defense-ready':'snap', continue:'snap', kick:'kick',
    defense:defenseAction, catch:'intercept', route:'callForPass', block:'block',
  })[mode];
}

export function createControls(container, { onPlayShortcut = () => false, onInputChange = () => {} } = {}) {
  if (!container) throw new Error('createControls requires a container');
  const root = document.createElement('div');
  root.className = 'gd-controls';
  root.innerHTML = `
    <div class="gd-stick" aria-label="Movement joystick"><i></i><b></b></div>
    <div class="gd-pad" data-pad="snap">${button('primary', 'Snap', 'gd-primary')}</div>
    <div class="gd-pad" data-pad="defense-ready">${button('switchPlayer', 'Switch')}${button('primary', 'Ready', 'gd-primary')}</div>
    <div class="gd-pad" data-pad="defense">${button('sprint', 'Sprint', 'gd-hold')}${button('switchPlayer', 'Switch')}${button('intercept', 'Pick')}${button('shed', 'Shed')}${button('hitStick', 'Hit Stick')}${button('primary', 'Tackle', 'gd-primary')}</div>
    <div class="gd-pad" data-pad="run">${button('spin', 'Spin')}${button('truck', 'Truck')}${button('stiff', 'Stiff arm')}${button('slide', 'Slide')}${button('dive', 'Dive')}${button('sprint', 'Sprint', 'gd-hold')}${button('juke', 'Juke', 'gd-primary')}</div>
    <div class="gd-pad" data-pad="catch">${button('switchPlayer', 'Switch')}${button('possessionCatch', 'Possess')}${button('racCatch', 'RAC')}${button('primary', 'Aggro', 'gd-primary')}</div>
    <div class="gd-pad" data-pad="route">${button('sprint', 'Sprint', 'gd-hold')}${button('primary', 'Call for pass', 'gd-primary')}</div>
    <div class="gd-pad" data-pad="block">${button('sprint', 'Sprint', 'gd-hold')}${button('primary', 'Block', 'gd-primary')}</div>
    <div class="gd-pad" data-pad="developing">${button('sprint', 'Sprint', 'gd-hold')}</div>
    <div class="gd-pad" data-pad="continue">${button('primary', 'Continue', 'gd-primary')}</div>
    <div class="gd-pass">
      <div class="gd-throws" role="group" aria-label="Pass type">${['bullet','touch','lob'].map(type => button(type,type)).join('')}${button('pumpFake', 'Pump')}</div>
      <div class="gd-receivers" role="group" aria-label="Pass targets"></div>
    </div>
    <div class="gd-pad gd-kick-pad" data-pad="kick">
      <div class="gd-aim" role="group" aria-label="Kick aim">${button('aimLeft', '←', 'gd-hold')}${button('centerAim', 'Center')}${button('aimRight', '→', 'gd-hold')}</div>
      ${button('primary', 'Power', 'gd-primary')}
    </div>`;
  container.append(root);

  const state = { target:null, throwType:'touch', move:null };
  const keys = new Set();
  const heldPointers = new Map();
  const passes = new Map();
  const stick = root.querySelector('.gd-stick');
  const knob = stick.querySelector('b');
  const receivers = root.querySelector('.gd-receivers');
  const pointerButtons = new Set();
  let joystick, joy = {x:0,y:0}, pad = {x:0,y:0}, padSprint = false;
  let gamepadIndex, gamepadTarget = 0, padButtons = new Set();
  let current = { active:false, mode:'', defenseAction:'tackle', receivers:[], touchSprint:'manual', playCount:0 };
  let receiverSignature = '', inputMethod = '', layoutSignature = '', throwType = 'touch';
  const touchScreen = window.matchMedia('(pointer: coarse)');

  function setInputMethod(method) {
    if (inputMethod === method) return;
    inputMethod = method;
    onInputChange(method);
  }

  function getInputMethod() {
    return inputMethod || (touchScreen.matches ? 'touch' : 'keyboard');
  }

  function selectThrow(type) {
    throwType = type;
    for (const el of root.querySelectorAll('.gd-throws button')) {
      el.setAttribute('aria-pressed', String(el.dataset.command === type));
    }
  }

  function target(index, type = throwType) {
    if (!current.active || current.mode !== 'pass' || !current.receivers[index]) return;
    state.target = index;
    state.throwType = type;
  }

  function command(action) {
    if (!current.active) return;
    if (action === 'primary') action = primaryCommand(current.mode, current.defenseAction);
    if (action === 'switchPlayer' && current.locked) return;
    if (playPulses.includes(action)) state[action] = true;
    if (Object.values(moveKeys).includes(action)) state.move = action;
    if (Object.values(throwKeys).includes(action)) selectThrow(action);
  }

  function startPass(event, index) {
    if (!current.active || current.mode !== 'pass' || event.button !== 0) return;
    event.preventDefault();
    setInputMethod(event.pointerType === 'mouse' ? 'keyboard' : 'touch');
    const el = event.currentTarget;
    passes.set(event.pointerId, { el, index, x:event.clientX, y:event.clientY });
    el.setPointerCapture(event.pointerId);
    el.classList.add('pressed');
  }

  function finishPass(event) {
    const pass = passes.get(event.pointerId);
    if (!pass || pass.el !== event.currentTarget) return;
    passes.delete(event.pointerId);
    pass.el.classList.remove('pressed');
    if (event.type !== 'pointerup') return;
    const dx = event.clientX - pass.x;
    const dy = event.clientY - pass.y;
    if (Math.hypot(dx,dy) < 20 || Math.abs(dy) >= Math.abs(dx)) target(pass.index, passGesture(dx,dy,throwType));
  }

  function bindTarget(el, index) {
    el.addEventListener('pointerdown', event => startPass(event,index));
    for (const type of ['pointerup','pointercancel','lostpointercapture']) el.addEventListener(type,finishPass);
    el.addEventListener('click', event => { if (event.detail === 0) target(index); });
  }

  function update(next = {}) {
    const prev = current;
    current = { ...current, ...next };
    if (!current.active && prev.active) clear();
    if (current.mode !== prev.mode && ['pass',''].includes(current.mode)) gamepadTarget = 0;
    const layout = [current.active,current.mode,current.kickStage,current.defenseAction,current.touchLayout,current.canSlide,current.locked].join('/');
    if (layout !== layoutSignature) {
      layoutSignature = layout;
      root.hidden = !current.active;
      root.dataset.mode = current.mode;
      root.dataset.locked = String(Boolean(current.locked));
      root.dataset.kickStage = current.kickStage || '';
      root.dataset.layout = current.touchLayout || 'auto';
      const kick = root.querySelector('.gd-kick-pad .gd-primary');
      kick.textContent = current.kickStage === 'accuracy' ? 'Kick' : 'Set power';
      const defense = root.querySelector('[data-pad="defense"]');
      defense.dataset.action = current.defenseAction;
      defense.querySelector('.gd-primary').textContent = { intercept:'Pick', shed:'Shed block', tackle:'Tackle' }[current.defenseAction];
      root.querySelector('[data-pad="run"] [data-command="slide"]').hidden = !current.canSlide;
      const showing = root.querySelector(`[data-pad="${current.mode}"]`);
      for (const [id, el] of heldPointers) {
        const carrySprint = el.dataset.command === 'sprint' && ['developing','run','defense','route','block'].includes(current.mode);
        if ((!showing?.contains(el) && !carrySprint) || (current.mode === 'kick' && current.kickStage !== 'power')) releaseButton(id,el);
      }
      if (['snap','continue'].includes(current.mode) || (current.mode === 'kick' && current.kickStage !== 'power')) releaseJoy();
    }
    const signature = JSON.stringify(current.receivers);
    if (signature !== receiverSignature) {
      receiverSignature = signature;
      receivers.replaceChildren();
      current.receivers.forEach((receiver,index) => {
        if (!receiver) return;
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'gd-action gd-receiver';
        el.dataset.receiver = index;
        el.style.setProperty('--route',receiver.color);
        el.textContent = index + 1;
        el.title = receiver.name;
        el.setAttribute('aria-label', `Pass to receiver ${index + 1}, ${receiver.name}`);
        bindTarget(el,index);
        receivers.append(el);
      });
    }
    const open = current.openReceivers || [];
    for (const el of receivers.children) {
      el.classList.toggle('is-open', !!open[el.dataset.receiver]);
      el.classList.toggle('is-selected', getInputMethod() === 'gamepad' && Number(el.dataset.receiver) === gamepadTarget);
    }
  }

  function setJoy(event) {
    joy = joystickVector(event.clientX - joystick.x, joystick.y - event.clientY, joystick.radius);
    knob.style.transform = `translate(${joystick.radius * .8 * joy.x}px, ${-joystick.radius * .8 * joy.y}px)`;
  }
  stick.addEventListener('pointerdown', event => {
    if (event.button !== 0 || joystick || !current.active) return;
    event.preventDefault();
    setInputMethod(event.pointerType === 'mouse' ? 'keyboard' : 'touch');
    const rect = stick.getBoundingClientRect();
    const localX = event.clientX - rect.left - rect.width / 2;
    const localY = event.clientY - rect.top - rect.height / 2;
    joystick = { id:event.pointerId, x:event.clientX, y:event.clientY, radius:rect.width * .33 };
    stick.style.setProperty('--origin-x', `${localX * .55}px`);
    stick.style.setProperty('--origin-y', `${localY * .55}px`);
    stick.classList.add('is-held');
    stick.setPointerCapture(event.pointerId);
  });
  stick.addEventListener('pointermove', event => { if (event.pointerId === joystick?.id) setJoy(event); });
  function releaseJoy(event) {
    if (event && event.pointerId !== joystick?.id) return;
    joystick = null;
    joy = {x:0,y:0};
    stick.classList.remove('is-held');
    knob.style.transform = '';
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) stick.addEventListener(type,releaseJoy);

  root.addEventListener('pointerdown', event => {
    const el = event.target.closest('[data-command]');
    if (!el || event.button !== 0 || !current.active) return;
    event.preventDefault();
    setInputMethod(event.pointerType === 'mouse' ? 'keyboard' : 'touch');
    if (el.classList.contains('gd-hold')) {
      heldPointers.set(event.pointerId,el);
      el.setPointerCapture(event.pointerId);
      el.classList.add('pressed');
      return;
    }
    command(el.dataset.command);
    el.setPointerCapture(event.pointerId);
    pointerButtons.add(el);
    el.classList.add('pressed');
  });
  function releaseButton(id,el) {
    heldPointers.delete(id);
    if (el && ![...heldPointers.values()].includes(el)) el.classList.remove('pressed');
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) root.addEventListener(type,event => {
    const el = event.target.closest('[data-command]');
    if (!el) return;
    pointerButtons.delete(el);
    releaseButton(event.pointerId,el);
  });
  root.addEventListener('click', event => {
    const el = event.target.closest('[data-command]');
    if (el && event.detail === 0) command(el.dataset.command);
  });

  function keyDown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey ||
      event.target?.closest?.('input,textarea,select,[contenteditable],dialog[open]') ||
      (event.key === ' ' && event.target?.closest?.('button') && !current.active)) return;
    const key = event.key.toLowerCase();
    const index = /^[1-5]$/.test(key) ? Number(key) - 1 : -1;
    if (!current.active) {
      if (!event.repeat && index >= 0 && onPlayShortcut(index)) {
        event.preventDefault();
        setInputMethod('keyboard');
      }
      return;
    }
    if (movementKeys[key] || key === 'shift') keys.add(key);
    else if (index < 0 && ![' ','k','0','u'].includes(key) && !throwKeys[key] && !moveKeys[key] && !defenseKeys[key]) return;
    event.preventDefault();
    setInputMethod('keyboard');
    if (event.repeat) return;
    if (key === ' ') {
      // Keyboard defense keeps a dedicated tackle command. Catching uses Space or R.
      command(current.mode === 'defense' ? 'tackle' : 'primary');
    } else if (index >= 0) target(index);
    else if (key === 'k' && current.mode === 'kick') command('kick');
    else if (key === '0' && current.mode === 'kick') command('centerAim');
    else if (key === 'u' && current.mode === 'pass') command('pumpFake');
    else if (key === 'c' && current.mode === 'defense') command('hitStick');
    else if ((key === 'c' || key === 'z') && current.mode === 'catch') command('possessionCatch');
    else if (key === 'x' && current.mode === 'catch') command('racCatch');
    else command(throwKeys[key] || moveKeys[key] || defenseKeys[key]);
  }
  function keyUp(event) { keys.delete(event.key.toLowerCase()); }
  document.addEventListener('keydown',keyDown);
  document.addEventListener('keyup',keyUp);
  root.addEventListener('contextmenu',event => event.preventDefault());

  function pollGamepad() {
    const device = [...(navigator.getGamepads?.() ?? [])].find(candidate => candidate?.connected);
    if (!device) {
      pad = {x:0,y:0};
      padSprint = false;
      padButtons.clear();
      gamepadIndex = undefined;
      return;
    }
    const down = new Set(device.buttons.flatMap((el,index) => el.pressed || el.value > .5 ? [index] : []));
    if (gamepadIndex !== device.index) {
      padButtons = down;
      gamepadIndex = device.index;
    }
    const edge = index => down.has(index) && !padButtons.has(index);
    pad = joystickVector(device.axes[0] || 0,-(device.axes[1] || 0),1);
    if (Math.hypot(pad.x,pad.y) < .11) pad = {x:0,y:0};
    padSprint = down.has(5);
    if (down.size || pad.x || pad.y) setInputMethod('gamepad');
    const count = current.receivers.length || current.playCount || 1;
    gamepadTarget = Math.min(gamepadTarget,count-1);
    if (edge(14)) gamepadTarget = (gamepadTarget + count - 1) % count;
    if (edge(15)) gamepadTarget = (gamepadTarget + 1) % count;
    if (edge(0)) {
      if (!current.active) onPlayShortcut(gamepadTarget);
      else if (current.mode === 'pass') target(gamepadTarget);
      else command('primary');
    }
    if (edge(1) && current.mode === 'run') command(down.has(4) ? 'juke' : 'spin');
    if (edge(2)) command('switchPlayer');
    if (edge(3)) command(current.mode === 'run' ? 'truck' : 'intercept');
    if (edge(4) && current.mode === 'defense') command('shed');
    if (edge(6)) target(gamepadTarget,'bullet');
    if (edge(7)) target(gamepadTarget,'lob');
    if (edge(12)) target(gamepadTarget,'touch');
    if (edge(13) && current.mode === 'run') command('dive');
    padButtons = down;
  }

  function read() {
    pollGamepad();
    const dir = direction => Object.entries(movementKeys).some(([key,value]) => direction === value && keys.has(key));
    const held = action => [...heldPointers.values()].some(el => el.dataset.command === action);
    const aim = Number(held('aimRight')) - Number(held('aimLeft'));
    let x = joy.x + pad.x + Number(dir('right')) - Number(dir('left')) + aim;
    let y = joy.y + pad.y + Number(dir('up')) - Number(dir('down'));
    const length = Math.max(1,Math.hypot(x,y));
    x /= length;
    y /= length;
    const sprint = held('sprint') || keys.has('shift') || padSprint ||
      (current.touchSprint === 'auto' && Math.hypot(joy.x,joy.y) > .88 && ['run','defense','route','block'].includes(current.mode));
    const output = { x,y,sprint,...state };
    for (const key of playPulses) delete state[key];
    state.move = null;
    state.target = null;
    return output;
  }

  function clear() {
    keys.clear();
    for (const [id,el] of heldPointers) releaseButton(id,el);
    for (const {el} of passes.values()) el.classList.remove('pressed');
    passes.clear();
    for (const el of pointerButtons) el.classList.remove('pressed');
    pointerButtons.clear();
    releaseJoy();
    pad = {x:0,y:0};
    padSprint = false;
    for (const key of playPulses) delete state[key];
    state.move = state.target = null;
  }

  function destroy() {
    document.removeEventListener('keydown',keyDown);
    document.removeEventListener('keyup',keyUp);
    root.remove();
  }
  selectThrow('touch');
  root.hidden = true;
  return { read, update, clear, destroy, bindTarget, getInputMethod, getThrowType:() => throwType, getSelectedTarget:() => gamepadTarget };
}
