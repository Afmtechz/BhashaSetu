import { brand } from "../components/Brand.js";

export function landingPage() {
  return `<header class="site-header"><div class="page-width header-inner">${brand()}
    <nav class="site-nav" id="site-navigation" aria-label="Main navigation"><a href="#how-it-works">How it works</a><a href="#the-classroom">The classroom</a><a href="#/login">Sign in</a><a class="button button-primary button-small" href="#/signup">Create account</a></nav><button class="menu-toggle site-menu-toggle" type="button" aria-controls="site-navigation" aria-expanded="false" data-action="site-menu">Menu</button>
  </div></header>
  <main>
    <section class="hero page-width">
      <div class="hero-copy"><p class="eyebrow">A little more room to understand</p>
        <h1>Keep every classroom’s original words close to the lesson.</h1>
        <p class="hero-lede">Create classrooms, invite students with a code, and save editable transcripts in English, Hindi, or Telugu.</p>
        <div class="hero-actions"><a class="button button-primary" href="#/signup">Create your account <span aria-hidden="true">→</span></a><span class="micro-note">Browser-local · transcripts stay on this device</span></div>
      </div>
      <article class="lesson-frame" aria-label="Transcript workspace availability">
        <div class="frame-top"><div><span class="frame-kicker">TRANSCRIPT WORKSPACE</span><h2>Start with a blank page</h2></div><span class="live-label">ON THIS DEVICE</span></div>
        <div class="frame-meta"><span>English · Hindi · Telugu</span><span>Original text only</span></div>
        <div class="lesson-rule"></div>
        <div class="caption-row"><span class="language-label">SAVED TRANSCRIPTS</span><p>No transcript has been saved to this classroom yet.</p></div>
        <div class="caption-row"><span class="language-label">TRANSLATION</span><p class="translation-unavailable">Unavailable until a translation provider is connected.</p></div>
        <div class="frame-bottom"><span>Text and accounts are stored in this browser only.</span><span class="mono">LOCAL</span></div>
      </article>
    </section>
    <section class="intro-band"><div class="page-width intro-inner"><p class="eyebrow">A shared classroom workspace</p><p class="intro-copy">Keep classroom details, participation, and original lesson transcripts together in one place on this device.</p></div></section>
    <section class="editorial-section page-width" id="how-it-works"><div class="section-title"><p class="eyebrow">A simple rhythm</p><h2>One lesson.<br>More ways in.</h2></div>
      <div class="steps-list"><article class="step-row"><span class="step-number">01</span><div><h3>Create a classroom</h3><p>Set its subject and transcript language. BhashaSetu creates a unique join code on this device.</p></div><span class="step-arrow" aria-hidden="true">↘</span></article>
      <article class="step-row"><span class="step-number">02</span><div><h3>Students join and participate</h3><p>Students enter the code, join the saved classroom, and ask the teacher for permission to speak.</p></div><span class="step-arrow" aria-hidden="true">↘</span></article>
      <article class="step-row"><span class="step-number">03</span><div><h3>Keep the original transcript</h3><p>Type or use supported browser speech recognition, then edit, save, and export the text.</p></div><span class="step-arrow" aria-hidden="true">↘</span></article></div>
    </section>
    <section class="classroom-band" id="the-classroom">    <div class="page-width classroom-inner"><div><p class="eyebrow">Made for the shared moment</p><h2>Teach to the room.<br>Keep the lesson close.</h2><p>Manage sessions, participants, speaking requests, and source-language transcripts across browser tabs. Hindi and Telugu are available as transcript languages; translated output requires a translation engine, which is not included.</p><a class="inline-link" href="#/signup">Create an account <span aria-hidden="true">→</span></a></div>
      <div class="classroom-note"><span class="note-mark" aria-hidden="true">↗</span><p>Keep the original lesson transcript with its classroom.</p><div class="note-bottom"><span>ENGLISH · HINDI · TELUGU</span><span>LOCAL CLASSROOMS</span></div></div></div></section>
    <section class="closing page-width"><div><p class="eyebrow">Begin in your browser</p><h2>Bring your classroom together.</h2></div><a class="button button-primary" href="#/signup">Create account <span aria-hidden="true">→</span></a></section>
  </main><footer class="site-footer"><div class="page-width footer-inner">${brand()}<p>Classrooms and original transcripts, together.</p><span class="mono">BROWSER-LOCAL · TRANSLATION UNAVAILABLE</span></div></footer>`;
}
