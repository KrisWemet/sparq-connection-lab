import Head from 'next/head';
import Link from 'next/link';
import { ArrowDown, ArrowUpRight } from 'lucide-react';
import { SparqLogo } from '@/components/brand/SparqMark';
import { MetaphorVisual } from '@/components/emotion/MetaphorVisual';
import { AmbientScene } from '@/components/emotion/EmotionalEnvironment';
import { PeterAvatar } from '@/components/dashboard/PeterAvatar';
import { emotionStyle } from '@/lib/visual-emotion';
import styles from '@/components/emotion/welcome.module.css';

/**
 * Public welcome page (proposal "The Welcome Page", 2026-12-01). Every claim
 * here points to something built: solo-first practice, the short version,
 * Peter's check-in, SharePrompt and Open together, Settings export/delete,
 * and the free plan in src/lib/plans.ts. No numbers, testimonials or
 * urgency (constitution §10). Reread this page when sharing, plans or Peter change.
 */
const DAY = [
  { kind: 'bridge' as const, title: 'Morning', body: 'Peter asks how you’re arriving, then gives you one small step.' },
  { kind: 'bloom' as const, title: 'Your day', body: 'Try it with your partner, or just in how you show up.' },
  { kind: 'flow' as const, title: 'Later', body: 'Tell Peter what happened. A step that didn’t happen tells you something too.' },
];

export default function Home() {
  return <div className={styles.welcome} style={emotionStyle('onboarding')}>
    <Head>
      <title>Sparq — Grow closer, even if you start alone</title>
      <meta name="description" content="A small daily practice for couples. Start on your own. Peter checks in and asks what happened. Private by default, with a fair free plan." />
    </Head>
    <header className={styles.header}>
      <Link href="/" aria-label="Sparq home"><SparqLogo /></Link>
      <nav aria-label="Welcome navigation"><Link href="/login" className={styles.signIn}>Sign In</Link><Link href="/signup" className={styles.smallButton}>Get Started <ArrowUpRight size={14} aria-hidden="true" /></Link></nav>
    </header>
    <main>
      <section className={styles.hero}>
        <AmbientScene />
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>A daily practice for couples</p>
          <h1>Grow closer, <em>even if you start alone.</em></h1>
          <p className={styles.description}>One small step each morning, your real life, then a gentle &ldquo;what happened?&rdquo; with Peter.</p>
          <div className={styles.actions}><Link href="/signup" className={styles.primary}>Start free <ArrowUpRight size={17} aria-hidden="true" /></Link><a href="#how-a-day-works" className={styles.secondary}>See how a day works <ArrowDown size={16} aria-hidden="true" /></a></div>
          <p className={styles.reassurance}>No partner needed to begin. Nothing is shared unless you choose.</p>
        </div>
        <div className={styles.heroArt}><MetaphorVisual kind="bridge" /><p>A little space. A new connection.</p></div>
        <a href="#how-a-day-works" className={styles.scrollNote}><span aria-hidden="true" />There is room to begin here<ArrowDown size={13} aria-hidden="true" /></a>
      </section>

      <section id="how-a-day-works" className={styles.section}>
        <p className={styles.eyebrow}>How a day works</p>
        <h2>Small enough <em>to keep doing.</em></h2>
        <ol className={styles.steps}>
          {DAY.map(step => <li key={step.kind}>
            <div className={styles.stepArt} aria-hidden="true"><MetaphorVisual kind={step.kind} quiet paused /></div>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </li>)}
        </ol>
        <p className={styles.note}>Busy day? There&rsquo;s a short version.</p>
      </section>

      <section className={styles.split}>
        <div className={styles.peterArt}><PeterAvatar state="welcoming" size={180} label="Peter the otter" /></div>
        <div className={styles.splitCopy}>
          <p className={styles.eyebrow}>Meet Peter</p>
          <h2>Peter <em>remembers.</em></h2>
          <p>Peter is an otter, and an AI. He remembers what you tried and asks how it went. He offers guesses, never labels, and you can always tell him he&rsquo;s wrong.</p>
          <p className={styles.smallPrint}>He isn&rsquo;t a therapist. If you need someone right now, <Link href="/help-now">Help Now</Link> is always here. <Link href="/how-sparq-works">How Peter is designed</Link></p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.privateCard}>
          <p className={styles.eyebrow}>Private by default</p>
          <h2>What you write <em>is yours.</em></h2>
          <ul className={styles.points}>
            <li>Your partner sees something only when you tap Share.</li>
            <li>Each day you both get the same question. Your answers open only if you both choose to open them.</li>
            <li>Download or delete everything, any time.</li>
          </ul>
          <Link href="/privacy" className={styles.textLink}>Read how privacy works</Link>
        </div>
      </section>

      <section className={styles.section}>
        <p className={styles.eyebrow}>A fair free plan</p>
        <h2>Free to start, <em>fair after that.</em></h2>
        <p className={styles.lead}>Try everything free for 14 days. After that, the daily practice stays free 3 days a week. Linking with your partner and safety tools are always free.</p>
        <Link href="/subscription" className={styles.textLink}>See the plans</Link>
      </section>

      <section className={styles.invitation}>
        <div className={styles.invitationArt}><MetaphorVisual kind="bloom" quiet paused /></div>
        <p className={styles.eyebrow}>Your next small step</p>
        <h2>You do not have to have<br /><em>it all figured out.</em></h2>
        <p>Start with your own daily practice. Invite your partner later if it helps.</p>
        <Link href="/signup" className={styles.primary}>Start free <ArrowUpRight size={17} aria-hidden="true" /></Link>
      </section>
    </main>
    <footer className={styles.footer}><div><SparqLogo /><p>A little closer to yourself. A little closer to each other.</p></div><nav aria-label="Footer"><a href="#how-a-day-works">How a day works</a><Link href="/privacy">Privacy</Link><Link href="/help-now">Help Now</Link><Link href="/login">Sign In</Link><Link href="/signup">Create Account</Link></nav><small>© {new Date().getFullYear()} Sparq Connection</small></footer>
  </div>;
}
