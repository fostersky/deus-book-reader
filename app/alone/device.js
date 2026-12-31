// What this device is, and how Deus speaks about it.
const ua = navigator.userAgent, touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1; // an iPad says that it is a Mac
export const DEVICE = /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) || touchMac ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'computer';
/** Safari's engine, which is what every browser on an iPhone runs on. */
export const WEBKIT = /AppleWebKit/.test(ua) && !/Chrom(e|ium)|Android/.test(ua);
export const APPLE = DEVICE === 'iPhone' || DEVICE === 'iPad';
export const HELD = APPLE || DEVICE === 'Android'; // used with fingers
/** In a window of its own: from the Home Screen, installed on a computer, or the program for computers. */
export const PROGRAM = /Electron/.test(ua);
/**
 * Where Deus's voices have to be light: on a phone, and in Safari, which gives a page one processor core and no more. A
 * computer that the others are too much for can have them too, by opening the page once with ?voices=light behind its address.
 */
const asked = () => { try { const m = /[?&]voices=(\w+)/.exec(location.search); if (m && m[1] === 'light') localStorage.deusLight = '1'; else if (m) delete localStorage.deusLight; return !!localStorage.deusLight; } catch { return false; } };
export const LIGHT = !PROGRAM && (HELD || WEBKIT || asked());
export const OWN_WINDOW = PROGRAM || navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: window-controls-overlay)').matches;

/** @param own whether Deus's own voices can speak here */
export function talkFor(own = true) {
  const it = APPLE ? DEVICE : DEVICE === 'Android' ? 'phone' : DEVICE === 'Mac' ? 'Mac' : 'computer', my = `This ${it}`, this_ = `this ${it}`;
  const where = DEVICE === 'Mac' ? 'in System Settings, under Accessibility, look for Voices' : DEVICE === 'Windows' ? 'in Windows Settings, under Time & language, Speech' : DEVICE === 'Android' ? 'in Android\u2019s settings, under Text-to-speech' : 'in its settings';
  return {
    reads: own ? 'AI voice' : `The ${it}\u2019s voice`, voice: `${my}\u2019s voice`, voiceNote: own ? 'Built into it' : 'The best one it has',
    noLanguage: `Deus\u2019s own voices speak English. For other languages it uses the voices of ${this_}${APPLE ? ', and it lets an app like this one have none for the language of this book.' : `: add one ${where}.`}`,
    noVoice: `${my} has no voice set up.${APPLE ? '' : ` Add one ${where}.`}`,
    noSound: `${my} didn\u2019t let Deus play sound just now. Press Listen again.`,
    instead: `Deus\u2019s own voice didn\u2019t start, so ${this_}\u2019s is reading`,
    slow: `This voice is hard work for ${this_}. If it keeps stopping, choose ${this_}\u2019s own voice.`,
    denied: 'Deus wasn\u2019t allowed to read it. Move it somewhere else and try again.',
    deniedPhoto: 'Deus wasn\u2019t allowed to read that picture. Save it on this device and try again.',
    deniedAudio: 'Deus wasn\u2019t allowed to read it.',
    move: 'Move it with the arrow keys, then press Enter',
    drag: HELD ? 'Hold and drag to move' : 'Drag a book to move it',
    use: `Use ${this_}\u2019s voice`,
    howVoice: `${own ? 'The voices are made on this device by an AI and need no internet. To have one read' : `This is a voice that comes with your ${it}. It needs no internet. To have it read`} from a certain word, ${HELD ? 'hold a finger on the word' : 'right-click the word'} and choose Listen.`,
  };
}
