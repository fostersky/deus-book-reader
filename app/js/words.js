// What the device is called, and the few sentences that differ from one kind of device to another.
const N = window.DeusNative || {};
export const TALK = {
  reads: 'AI voice', voice: 'Android\u2019s voice', voiceNote: 'Set up in Android\u2019s settings',
  noLanguage: 'Deus\u2019s own voices speak English. For other languages it uses Android\u2019s: add one in Android\u2019s settings, under Text-to-speech.',
  noVoice: 'Android has no voice set up. Add one in its settings, under Text-to-speech.',
  noSound: 'Android didn\u2019t let Deus play sound just now. Press Listen again.',
  instead: 'Deus\u2019s own voice didn\u2019t start, so Android\u2019s is reading',
  slow: 'This voice is hard work for this device. If it keeps stopping, choose Android\u2019s voice.',
  denied: 'Android wouldn\u2019t let Deus read it. Move it to Downloads and try again.',
  deniedPhoto: 'Android wouldn\u2019t let Deus read that picture. Save it to this device and try again.',
  deniedAudio: 'Android wouldn\u2019t let Deus read it.',
  howVoice: 'The voice is made on this device by an AI and needs no internet. To have it read from a certain word, hold a finger on the word and choose Listen.',
  move: 'Move it with the D-pad, then press A',
  drag: 'Hold and drag to move',
  ...N.talk,
};
