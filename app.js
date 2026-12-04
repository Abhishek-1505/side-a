'use strict';

const $ = (id) => document.getElementById(id);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const notes = {
  travel: { icon: 'travel', kicker: 'THE POSTCARDS', title: 'Where to next?', body: "A few places on the wall, and plenty of space for more. I'd love to hear which place is still at the top of your list.", foot: 'You can tell me over coffee.' },
  art: { icon: 'art', kicker: 'THE LITTLE GALLERY', title: 'A wall for your eye.', body: "Some pencil drawings, some art on the record sleeves. I thought you'd appreciate a place where someone paid attention to the little details.", foot: 'You get to critique the interiors.' },
  records: { icon: 'record', kicker: 'COFFEE & RECORDS', title: 'A whole wall to browse.', body: "The vinyl café you told me about deserved a proper collection. Sleeves to flick through, good speakers, and an afternoon with no rush.", foot: "I'll let you pick the next record." },
  ideas: { icon: 'pencil', kicker: 'THE OPEN SKETCHBOOK', title: 'Room for the next idea.', body: "I like that you have things you want to build and places you want to go. I'd love to hear what you're most excited about working on.", foot: 'Big plans welcome at this table.' },
  dog: { icon: 'paw', kicker: 'THE MOST IMPORTANT GUEST', title: 'Obviously, a dog.', body: "I couldn't make a place for you without one. He's already claimed the warmest spot. I think we can work around him.", foot: 'He seems to approve of the café.' }
};

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4000);
}

class CafeMusic {
  constructor() {
    this.context = null;
    this.loaded = null;
    this.buffers = {};
    this.sources = {};
    this.gains = {};
    this.side = 'a';
    this.wanted = false;
    this.volume = .35;
    this.error = false;
  }

  createContext() {
    if (this.context) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('Audio unavailable');
    this.context = new AudioContextClass();
    this.master = this.context.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.context.destination);
    for (const side of ['a', 'b']) {
      this.gains[side] = this.context.createGain();
      this.gains[side].gain.value = 0;
      this.gains[side].connect(this.master);
    }
    this.context.addEventListener('statechange', () => this.updateUI());
  }

  load() {
    if (this.loaded) return this.loaded;
    this.loaded = Promise.all(['a', 'b'].map(async (side) => {
      const response = await fetch(`assets/side-${side}.mp3`);
      if (!response.ok) throw new Error('Music unavailable');
      const bytes = await response.arrayBuffer();
      this.buffers[side] = await this.context.decodeAudioData(bytes);
    })).catch(error => { this.loaded = null; throw error; });
    return this.loaded;
  }

  startSource(side) {
    if (this.sources[side]) return;
    const source = this.context.createBufferSource();
    source.buffer = this.buffers[side];
    source.loop = true;
    source.connect(this.gains[side]);
    source.start();
    this.sources[side] = source;
  }

  async enable() {
    this.wanted = true;
    this.error = false;
    $('soundLabel').textContent = 'Warming up…';
    try {
      this.createContext();
      await this.context.resume();
      await this.load();
      if (!this.wanted) return;
      this.startSource(this.side);
      this.transition(1.6);
      this.setVolume(this.volume);
      this.updateUI();
    } catch (error) {
      this.wanted = false;
      this.error = true;
      this.updateUI();
      toast('The music needs another tap. You can still explore everything.');
    }
  }

  mute() {
    this.wanted = false;
    if (this.context) this.ramp(this.master.gain, 0, .4);
    this.updateUI();
  }

  ramp(param, value, duration) {
    const now = this.context.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(value, now + duration);
  }

  setVolume(value) {
    this.volume = value;
    if (this.context) this.ramp(this.master.gain, this.wanted ? value : 0, .25);
    this.updateUI();
  }

  setSide(side) {
    this.side = side;
    if (this.buffers[side] && this.context) {
      this.startSource(side);
      this.transition(3.5);
    }
    this.updateUI();
  }

  transition(seconds) {
    for (const side of ['a', 'b']) this.ramp(this.gains[side].gain, side === this.side ? 1 : 0, seconds);
  }

  updateUI() {
    const playing = this.wanted && !!this.sources[this.side] && this.context?.state === 'running' && this.volume > 0;
    $('soundButton').setAttribute('aria-pressed', String(playing));
    $('soundButton').setAttribute('aria-label', playing ? 'Mute music' : 'Turn music on');
    $('soundIcon').setAttribute('href', playing ? '#icon-sound' : '#icon-mute');
    $('invitationSound').setAttribute('aria-pressed', String(playing));
    $('invitationSound').setAttribute('aria-label', playing ? 'Mute music' : 'Turn music on');
    $('invitationSoundIcon').setAttribute('href', playing ? '#icon-sound' : '#icon-mute');
    $('soundLabel').textContent = this.error ? 'Try sound' : playing ? 'Sound on' : 'Sound off';
    document.body.classList.toggle('music-on', playing);
    $('trackSide').textContent = this.side === 'a' ? 'SIDE A · THE CAFÉ' : 'SIDE B · JUST FOR YOU';
    $('trackTitle').textContent = this.side === 'a' ? 'A slow afternoon' : 'A table for two';
    $('listeningNote').textContent = this.side === 'a' ? 'soft keys, warm coffee, nowhere to rush.' : 'a softer song, and a little courage.';
  }
}

const music = new CafeMusic();
let manuallyMuted = false;
let entered = false;
let entering = false;
let lastInvitationTrigger = null;
let invitationTimer = null;
let invitationStage = 0;
const discovered = new Set();
const discoveryCount = Object.keys(notes).length;

function updateDiscoveryProgress() {
  const count = discovered.size;
  const unlocked = count === discoveryCount;
  $('discoveryProgress').value = count;
  $('discoveryStatus').textContent = unlocked
    ? "All five found. There's a record waiting for you."
    : count === 0 ? 'Five little things to discover before the record.'
    : `${count} of ${discoveryCount} discovered. Take a look at the others.`;
  $('recordButton').disabled = !unlocked;
  $('sideBButton').disabled = !unlocked;
  $('recordButton').setAttribute('aria-label', unlocked
    ? 'Play Side B and open your invitation'
    : 'Explore all five details to unlock the record player');
  $('sideBKicker').textContent = unlocked ? 'THIS ONE IS FOR YOU' : 'A LITTLE SOMETHING FOR LAST';
  $('sideBHint').textContent = unlocked ? 'Put the record on' : `${discoveryCount - count} little ${discoveryCount - count === 1 ? 'detail' : 'details'} left to explore`;
  document.body.classList.toggle('record-unlocked', unlocked);
}

$('enterButton').addEventListener('click', () => {
  if (entering) return;
  entering = true;
  if (!manuallyMuted) void music.enable();
  $('cover').classList.add('closing-cover');
  setTimeout(() => {
    entered = true;
    entering = false;
    $('cover').hidden = true;
    $('cover').classList.remove('closing-cover');
    $('cafe').hidden = false;
    document.body.classList.add('page-entered');
    $('cafeTitle').setAttribute('tabindex', '-1');
    $('cafeTitle').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, reducedMotion ? 0 : 330);
});

$('homeButton').addEventListener('click', () => {
  if (!entered) return;
  clearTimeout(invitationTimer);
  if ($('invitationDialog').open) $('invitationDialog').close();
  $('cafe').hidden = true;
  $('cover').hidden = false;
  document.body.classList.remove('page-entered', 'romantic');
  music.setSide('a');
  entered = false;
  $('enterButton').focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'instant' });
});

function toggleSound() {
  if (music.wanted && music.volume > 0) {
    manuallyMuted = true;
    music.mute();
  } else {
    manuallyMuted = false;
    if (music.volume === 0) { $('volume').value = '35'; music.setVolume(.35); }
    void music.enable();
  }
}
$('soundButton').addEventListener('click', toggleSound);
$('invitationSound').addEventListener('click', toggleSound);

$('volume').addEventListener('input', event => {
  music.setVolume(Number(event.target.value) / 100);
});

document.querySelectorAll('[data-note]').forEach(button => {
  button.addEventListener('click', () => {
    const key = button.dataset.note;
    const note = notes[key];
    discovered.add(key);
    updateDiscoveryProgress();
    $('noteIcon').querySelector('use').setAttribute('href', `#icon-${note.icon}`);
    $('noteKicker').textContent = note.kicker;
    $('noteTitle').textContent = note.title;
    $('noteBody').textContent = note.body;
    $('noteFoot').textContent = note.foot;
    document.querySelectorAll('[data-note]').forEach(other => {
      const selected = other.dataset.note === key;
      other.classList.toggle('active', selected);
      other.setAttribute('aria-pressed', String(selected));
      if (selected) other.classList.add('visited');
    });
    $('noteCard').classList.remove('changing');
    void $('noteCard').offsetWidth;
    $('noteCard').classList.add('changing');
    if (key === 'dog') dogHello();
  });
});

function dogHello() {
  if (reducedMotion) return;
  $('dogHearts').replaceChildren();
  for (let i = 0; i < 5; i++) {
    const heart = document.createElement('span');
    heart.textContent = '♡';
    heart.style.setProperty('--delay', `${i * .16}s`);
    heart.style.setProperty('--drift', `${(i - 2) * 17}px`);
    $('dogHearts').append(heart);
  }
  setTimeout(() => $('dogHearts').replaceChildren(), 2600);
}

function openInvitation(event) {
  if (discovered.size !== discoveryCount) return;
  lastInvitationTrigger = event.currentTarget;
  clearTimeout(invitationTimer);
  renderInvitationStage(0);
  document.body.classList.add('romantic');
  music.setSide('b');
  if (!manuallyMuted && !music.wanted) void music.enable();
  invitationTimer = setTimeout(() => {
    if (!$('invitationDialog').open && entered) {
      $('invitationDialog').showModal();
      document.body.style.overflow = 'hidden';
      $('invitationDialog').scrollTop = 0;
      $('closeInvitation').focus({ preventScroll: true });
    }
  }, reducedMotion ? 0 : 950);
}
$('recordButton').addEventListener('click', openInvitation);
$('sideBButton').addEventListener('click', openInvitation);
updateDiscoveryProgress();
$('closeInvitation').addEventListener('click', () => $('invitationDialog').close());
$('invitationDialog').addEventListener('click', event => {
  if (event.target !== $('invitationDialog')) return;
  const bounds = $('invitationDialog').getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) $('invitationDialog').close();
});
$('invitationDialog').addEventListener('close', () => {
  document.body.style.overflow = '';
  lastInvitationTrigger?.focus({ preventScroll: true });
});

const invitationStages = [
  {
    eyebrow: "OKAY, HERE'S WHY I MADE THIS.",
    title: 'Palak, will you go on ', emphasis: 'a date with me?',
    copy: 'We could nerd out about our hobbies over coffee, or whatever you like.',
    ask: "I don't really know the good places yet, so maybe you can choose? I'd just like to spend some time with you.",
    yes: "I'd like that", no: 'Maybe another time',
    footer: 'Either way, I hope this made you smile.'
  },
  {
    eyebrow: "I'VE CALLED IN SOME BACKUP.",
    title: 'Pretty ', emphasis: 'please?',
    copy: 'I was trying to play it cool, but this little guy insisted on helping.',
    ask: 'Your choice of place. Coffee, a walk, an art gallery… whatever you feel like.',
    yes: 'Okay, yes', no: 'Still no',
    footer: 'The puppy is terrible at playing it cool.'
  },
  {
    eyebrow: 'ONE MORE SMALL PROPOSAL.',
    title: 'You can judge ', emphasis: 'the interiors.',
    copy: 'We can nerd out about art, swap travel wishlists, and quietly rate the café furniture.',
    ask: 'Consider it a date with an optional design review. You choose the place; I come prepared with questions.',
    yes: 'You had me at design review', no: 'Nope',
    footer: 'The puppy has requested a second opinion.'
  },
  {
    eyebrow: 'MANAGEMENT HAS CHANGED.',
    title: 'Okay, my wingman ', emphasis: 'has taken over.',
    copy: "He says I can build an entire café but apparently can't pick a place for one date.",
    ask: "His very professional advice: text me, choose somewhere you like, and let's go nerd out together.",
    yes: "Yes, I'll text you", no: null,
    footer: 'He accepts consulting fees in biscuits.'
  }
];

function setInvitationTitle(prefix, emphasis) {
  const em = document.createElement('em');
  em.textContent = emphasis;
  $('invitationTitle').replaceChildren(document.createTextNode(prefix), em);
}

function renderInvitationStage(stage) {
  invitationStage = Math.min(stage, invitationStages.length - 1);
  const content = invitationStages[invitationStage];
  $('invitationDialog').dataset.invitationStage = String(invitationStage);
  document.querySelector('.vinyl-sleeve').hidden = invitationStage > 0;
  $('puppyMoment').hidden = invitationStage === 0;
  $('puppyJob').hidden = invitationStage !== 3;
  $('invitationEyebrow').textContent = content.eyebrow;
  setInvitationTitle(content.title, content.emphasis);
  $('invitationCopy').textContent = content.copy;
  $('invitationAsk').textContent = content.ask;
  $('yesLabel').textContent = content.yes;
  $('laterButton').textContent = content.no || '';
  $('laterButton').hidden = content.no === null;
  $('invitationFooter').textContent = content.footer;
  $('invitationFooter').hidden = false;
  document.querySelector('.invitation-actions').hidden = false;
  $('responsePanel').hidden = true;
  $('copyReply').textContent = 'Copy a text for Abhishek';
  $('copyStatus').textContent = '';
  $('invitationDialog').scrollTop = 0;
  if ($('invitationDialog').open) $('invitationTitle').focus({ preventScroll: true });
}

function acceptDate() {
  $('invitationDialog').dataset.invitationStage = 'accepted';
  $('invitationEyebrow').textContent = 'WELL, THAT MADE MY DAY.';
  setInvitationTitle("It's a ", 'date, then.');
  $('invitationCopy').textContent = "Text me and tell me where you'd like to go :)";
  $('invitationAsk').textContent = "Coffee or whatever you fancy. You pick the place; I'll bring the enthusiasm and probably too many questions.";
  $('puppyJob').hidden = true;
  document.querySelector('.invitation-actions').hidden = true;
  $('invitationFooter').hidden = true;
  $('responsePanel').hidden = false;
  $('copyStatus').textContent = '';
  $('invitationDialog').scrollTop = 0;
  $('invitationTitle').focus({ preventScroll: true });
}

$('yesButton').addEventListener('click', acceptDate);
$('laterButton').addEventListener('click', () => renderInvitationStage(invitationStage + 1));
$('copyReply').addEventListener('click', async () => {
  const reply = "Hey Abhishek, yes to the date :) I'll pick a place. Let's nerd out over coffee or something fun.";
  try {
    await navigator.clipboard.writeText(reply);
    $('copyStatus').textContent = 'Copied. You can paste it into your chat with Abhishek.';
    $('copyReply').textContent = 'Reply copied';
  } catch {
    $('copyStatus').textContent = reply;
    $('copyStatus').style.userSelect = 'text';
    $('copyReply').textContent = 'Select and copy the reply below';
  }
});

for (let i = 0; i < 18 && !reducedMotion; i++) {
  const flake = document.createElement('i');
  flake.className = 'snowflake';
  flake.style.setProperty('--left', `${(i * 37 + 13) % 100}%`);
  flake.style.setProperty('--duration', `${8 + i % 6}s`);
  flake.style.setProperty('--delay', `${-i * 1.7}s`);
  $('snow').append(flake);
}

document.addEventListener('visibilitychange', () => {
  if (!music.context) return;
  if (document.hidden) void music.context.suspend();
  else if (music.wanted) void music.context.resume().catch(() => music.updateUI());
});
window.addEventListener('pagehide', () => { if (music.context) void music.context.suspend(); });
window.addEventListener('pageshow', () => { if (music.context && music.wanted) void music.context.resume().catch(() => music.updateUI()); });
