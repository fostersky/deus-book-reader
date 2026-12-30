// What this device is, and how Deus speaks about it.
const ua = navigator.userAgent, touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1; // an iPad says that it is a Mac
export const DEVICE = /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) || touchMac ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'computer';
/** Safari's engine, which is what every browser on an iPhone runs on. */
export const WEBKIT = /AppleWebKit/.test(ua) && !/Chrom(e|ium)|Android/.test(ua);
export const APPLE = DEVICE === 'iPhone' || DEVICE === 'iPad';
export const HELD = APPLE || DEVICE === 'Android'; // used with fingers
/** In a window of its own: from the Home Screen, installed on a computer, or the program for computers. */
export const PROGRAM = /Electron/.test(ua);
export const OWN_WINDOW = PROGRAM || navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: window-controls-overlay)').matches;

export function talkFor() {
  const it = APPLE ? DEVICE : DEVICE === 'Android' ? 'phone' : DEVICE === 'Mac' ? 'Mac' : 'computer', my = `This ${it}`, this_ = `this ${it}`;
  const where = APPLE ? 'in Settings, under Accessibility, look for Voices' : DEVICE === 'Mac' ? 'in System Settings, under Accessibility, look for Voices' : DEVICE === 'Windows' ? 'in Windows Settings, under Time & language, Speech' : DEVICE === 'Android' ? 'in Android\u2019s settings, under Text-to-speech' : 'in its settings';
  return {
    reads: HELD ? `The ${it}\u2019s voice` : 'AI voice', voice: `${my}\u2019s voice`, voiceNote: HELD ? 'The best one it has' : 'Built into it',
    noLanguage: `Deus\u2019s own voices speak English. For other languages it uses the voices of ${this_}: add one ${where}.`,
    noVoice: `${my} has no voice set up. Add one ${where}.`,
    noSound: `${my} didn\u2019t let Deus play sound just now. Press Listen again.`,
    instead: `Deus\u2019s own voice didn\u2019t start, so ${this_}\u2019s is reading`,
    slow: `This voice is hard work for ${this_}. If it keeps stopping, choose ${this_}\u2019s own voice.`,
    denied: 'Deus wasn\u2019t allowed to read it. Move it somewhere else and try again.',
    deniedPhoto: 'Deus wasn\u2019t allowed to read that picture. Save it on this device and try again.',
    deniedAudio: 'Deus wasn\u2019t allowed to read it.',
    move: 'Move it with the arrow keys, then press Enter',
    drag: HELD ? 'Hold and drag to move' : 'Drag a book to move it',
    use: `Use ${this_}\u2019s voice`,
    howVoice: HELD ? `This is a voice that comes with your ${it}. It needs no internet. To have it read from a certain word, hold a finger on the word and choose Listen.` : `The voices are made on this device by an AI and need no internet. To have one read from a certain word, right-click the word and choose Listen.`,
  };
}
