// Runs the voice in a process of its own: it takes a gigabyte of memory, which is given back when nobody listens anymore.
import { utilityProcess } from 'electron';

const IDLE = 90000;

export class Voice {
  constructor(script, files) { this.script = script; this.files = files; this.jobs = new Map(); this.n = 0; }

  work() {
    clearTimeout(this.rest);
    if (this.proc) return this.proc;
    const p = this.proc = utilityProcess.fork(this.script, [this.files], { serviceName: 'Deus voice', stdio: 'ignore' });
    p.on('message', ({ n, ...said }) => { const go = this.jobs.get(n); this.jobs.delete(n); if (go) go(said); this.later(); });
    // it ends by itself when it can't run on this computer; the page then has the browser do it
    p.on('exit', () => { if (this.proc !== p) return; this.proc = null; for (const go of this.jobs.values()) go({ reason: 'engine' }); this.jobs.clear(); });
    return p;
  }
  later() { clearTimeout(this.rest); if (!this.jobs.size) this.rest = setTimeout(() => { const p = this.proc; if (!p || this.jobs.size) return; this.proc = null; p.kill(); }, IDLE); }

  warm() { this.work(); this.later(); }
  say({ voice, speed, sounds }) { return new Promise(done => { const n = ++this.n; this.jobs.set(n, done); this.work().postMessage({ n, voice: String(voice), speed: +speed, sounds: String(sounds) }); }); }
  hush() { for (const go of this.jobs.values()) go({ reason: 'hushed' }); this.jobs.clear(); if (this.proc) { this.proc.postMessage({ hush: true }); this.later(); } }
}
