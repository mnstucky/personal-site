'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import RetroPortrait from './components/RetroPortrait';
import { resumeData } from './data/resume';

const CORE_STACK = [
  '.NET',
  'TypeScript',
  'React',
  'C++',
  'AI Systems',
  'Next.js',
];

function PixelTerminalIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      width='14'
      height='12'
      viewBox='0 0 14 12'
      fill='none'
      aria-hidden
      shapeRendering='crispEdges'
      className={`shrink-0 ${className}`}
    >
      <rect x='0' y='0' width='14' height='12' fill='currentColor' opacity='0.18' />
      <rect x='0' y='0' width='14' height='2' fill='currentColor' />
      <rect x='0' y='10' width='14' height='2' fill='currentColor' />
      <rect x='0' y='2' width='2' height='8' fill='currentColor' />
      <rect x='12' y='2' width='2' height='8' fill='currentColor' />
      <rect x='3' y='4' width='1.5' height='1.5' fill='currentColor' />
      <rect x='4.5' y='5.5' width='1.5' height='1.5' fill='currentColor' />
      <rect x='3' y='7' width='1.5' height='1.5' fill='currentColor' />
      <rect x='7' y='7' width='3.5' height='1.5' fill='currentColor' />
    </svg>
  );
}

function PixelLinkedInIcon() {
  return (
    <svg
      width='15'
      height='15'
      viewBox='0 0 15 15'
      fill='none'
      aria-hidden
      shapeRendering='crispEdges'
      className='shrink-0'
    >
      <rect x='0' y='0' width='15' height='15' fill='currentColor' opacity='0.14' />
      <rect x='0' y='0' width='15' height='1.5' fill='currentColor' />
      <rect x='0' y='13.5' width='15' height='1.5' fill='currentColor' />
      <rect x='0' y='1.5' width='1.5' height='12' fill='currentColor' />
      <rect x='13.5' y='1.5' width='1.5' height='12' fill='currentColor' />
      {/* Pixel "in" glyph */}
      <rect x='3.5' y='3.5' width='2' height='2' fill='currentColor' />
      <rect x='3.5' y='6.5' width='2' height='5' fill='currentColor' />
      <rect x='7' y='6.5' width='2' height='5' fill='currentColor' />
      <rect x='9' y='6.5' width='2.5' height='1.5' fill='currentColor' />
      <rect x='10' y='8' width='1.5' height='3.5' fill='currentColor' />
    </svg>
  );
}

function PixelGitHubIcon() {
  return (
    <svg
      width='15'
      height='15'
      viewBox='0 0 15 15'
      fill='none'
      aria-hidden
      shapeRendering='crispEdges'
      className='shrink-0'
    >
      <rect x='0' y='0' width='15' height='15' fill='currentColor' opacity='0.14' />
      <rect x='0' y='0' width='15' height='1.5' fill='currentColor' />
      <rect x='0' y='13.5' width='15' height='1.5' fill='currentColor' />
      <rect x='0' y='1.5' width='1.5' height='12' fill='currentColor' />
      <rect x='13.5' y='1.5' width='1.5' height='12' fill='currentColor' />
      {/* Pixel octocat silhouette */}
      <rect x='4' y='3.5' width='1.5' height='1.5' fill='currentColor' />
      <rect x='9.5' y='3.5' width='1.5' height='1.5' fill='currentColor' />
      <rect x='4' y='5' width='7' height='4' fill='currentColor' />
      <rect x='5.5' y='6.5' width='1' height='1' fill='#151412' />
      <rect x='8.5' y='6.5' width='1' height='1' fill='#151412' />
      <rect x='5.5' y='9' width='4' height='2.5' fill='currentColor' />
      <rect x='3.5' y='9.5' width='2' height='1' fill='currentColor' />
    </svg>
  );
}

function PixelBrandMark() {
  return (
    <svg
      width='16'
      height='16'
      viewBox='0 0 8 8'
      fill='none'
      aria-hidden
      shapeRendering='crispEdges'
      className='shrink-0'
    >
      <rect x='0' y='1' width='8' height='6' fill='#2a2620' />
      <rect x='1' y='0' width='6' height='1' fill='#f0b44c' />
      <rect x='1' y='7' width='6' height='1' fill='#5e5648' />
      <rect x='0' y='1' width='1' height='6' fill='#f0b44c' />
      <rect x='7' y='1' width='1' height='6' fill='#5e5648' />
      <rect x='2' y='2' width='1' height='4' fill='#f3efe6' />
      <rect x='3' y='3' width='1' height='1' fill='#f0b44c' />
      <rect x='4' y='3' width='1' height='1' fill='#e67355' />
      <rect x='5' y='2' width='1' height='4' fill='#f3efe6' />
    </svg>
  );
}

function SteppedDivider() {
  return (
    <div aria-hidden className='flex items-center gap-1.5 mt-3 mb-10'>
      <span className='w-6 h-1.5 bg-[#f0b44c]' />
      <span className='w-4 h-1.5 bg-[#e67355]' />
      <span className='w-3 h-1.5 bg-[#6dd6a2]' />
      <span className='w-1.5 h-1.5 bg-[#5e5648]' />
      <span className='w-1.5 h-1.5 bg-[#3a352c]' />
    </div>
  );
}

export default function Home() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 80);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const navLinks = (
    <div className='flex items-center gap-3.5 sm:gap-7 shrink-0'>
      <a
        href='#about'
        className='font-pixel-ui text-[11px] sm:text-xs tracking-wider text-[#b5ad9d] hover:text-[#f0b44c] transition-colors whitespace-nowrap'
      >
        About
      </a>
      <a
        href='#experience'
        className='font-pixel-ui text-[11px] sm:text-xs tracking-wider text-[#b5ad9d] hover:text-[#f0b44c] transition-colors whitespace-nowrap'
      >
        Work
      </a>
      <Link
        href='/terminal'
        className='inline-flex items-center gap-1.5 font-pixel-ui text-[11px] sm:text-xs tracking-wider text-[#6dd6a2] hover:text-[#f3efe6] transition-colors whitespace-nowrap'
      >
        <PixelTerminalIcon className='hidden sm:block' />
        Terminal
      </Link>
    </div>
  );

  return (
    <div className='retro-site relative min-h-screen overflow-x-clip'>
      {/* Ultra-subtle CRT scanlines across viewport */}
      <div
        aria-hidden
        className='pointer-events-none fixed inset-0 z-10 retro-scanlines'
      />

      {/* Nav */}
      <header className='fixed top-0 z-50 left-1/2 -translate-x-1/2 w-full max-w-5xl pointer-events-none'>
        {/* Unscrolled nav */}
        <div
          className={`relative flex items-center justify-between gap-3 px-5 sm:px-10 py-5 sm:py-6 pointer-events-auto transition-opacity duration-200 ${
            scrolled ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <a
            href='#top'
            className='inline-flex items-center gap-2 sm:gap-2.5 font-pixel-ui text-[11px] sm:text-sm tracking-wider text-[#f3efe6] hover:text-[#f0b44c] transition-colors whitespace-nowrap shrink-0'
          >
            <PixelBrandMark />
            <span>MATT STUCKY</span>
          </a>
          {navLinks}
          <div
            className={`absolute bottom-0 left-5 right-5 sm:left-10 sm:right-10 h-[2px] bg-[#2a2620] origin-center transition-transform ease-in-out ${
              scrolled
                ? 'duration-200 delay-0 scale-x-0'
                : 'duration-300 delay-150 scale-x-100'
            }`}
          />
        </div>

        {/* Scrolled floating pixel bar */}
        <div className='absolute top-0 left-0 right-0 flex justify-center px-3.5 sm:px-8'>
          <nav
            aria-label='Primary navigation'
            className={`pointer-events-auto flex items-center justify-between gap-3 mt-3 w-full pixel-panel px-3.5 sm:px-5 py-3 transition-all ease-out ${
              scrolled
                ? 'duration-200 opacity-100 translate-y-0'
                : 'duration-150 opacity-0 -translate-y-4 pointer-events-none'
            }`}
          >
            <a
              href='#top'
              className='inline-flex items-center gap-2 sm:gap-2.5 font-pixel-ui text-[11px] sm:text-sm tracking-wider text-[#f3efe6] hover:text-[#f0b44c] transition-colors whitespace-nowrap shrink-0'
            >
              <PixelBrandMark />
              <span>MATT STUCKY</span>
            </a>
            {navLinks}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main id='top' className='relative z-20 w-full max-w-5xl mx-auto'>
        {/* Hero */}
        <section className='min-h-screen flex flex-col lg:flex-row items-center justify-center gap-9 lg:gap-16 px-6 sm:px-10 pt-24 pb-12 sm:pt-28 sm:pb-16'>
          {/* Copy */}
          <div className='flex flex-col items-center text-center lg:items-start lg:text-left max-w-xl'>
            <p className='font-pixel-ui text-[11px] sm:text-xs tracking-[0.2em] uppercase text-[#f0b44c] mb-4 sm:mb-5'>
              <span className='inline-block'>Senior Software Engineer</span>
              <span className='hidden sm:inline text-[#5e5648] mx-2'>{'//'}</span>
              <span className='block sm:inline text-[#857d6e] mt-1 sm:mt-0'>
                Wichita, KS
              </span>
            </p>

            <h1 className='font-pixel-display text-5xl sm:text-7xl lg:text-[5.25rem] font-bold leading-[0.98] tracking-[-0.02em] text-[#f3efe6] pixel-heading-shadow mb-5 sm:mb-7'>
              Hi, I&apos;m Matt.
              <span
                aria-hidden
                className='inline-block w-2.5 sm:w-4 h-[0.72em] bg-[#f0b44c] ml-2 sm:ml-2.5 align-baseline pixel-cursor'
              />
            </h1>

            <p className='text-[#b5ad9d] text-[15px] sm:text-lg max-w-lg leading-relaxed'>
              I design and build software — clean code, thoughtful interfaces,
              and the latest AI innovations.
            </p>

            <div className='mt-8 sm:mt-10 flex flex-wrap items-center justify-center lg:justify-start gap-3.5 sm:gap-4'>
              <Link
                id='hero-open-terminal'
                href='/terminal'
                className='pixel-btn-primary inline-flex items-center gap-2.5 px-5 py-3 font-pixel-ui text-xs tracking-wider uppercase'
              >
                <PixelTerminalIcon />
                Open Terminal
              </Link>
              <a
                id='hero-learn-more'
                href='#about'
                className='pixel-btn-secondary inline-flex items-center gap-2 px-5 py-3 font-pixel-ui text-xs tracking-wider uppercase'
              >
                Learn more
                <span aria-hidden className='text-[#f0b44c]'>
                  ↓
                </span>
              </a>
            </div>
          </div>

          {/* Framed Portrait with live 8-bit sprite toggle */}
          <RetroPortrait />
        </section>

        {/* About */}
        <section
          id='about'
          className='max-w-3xl mx-auto px-6 sm:px-10 py-24 sm:py-28 scroll-mt-20'
        >
          <p className='font-pixel-ui text-[11px] tracking-[0.22em] uppercase text-[#857d6e] mb-2'>
            01 // About
          </p>
          <h2 className='font-pixel-display text-4xl sm:text-5xl font-bold text-[#f3efe6] tracking-[-0.01em]'>
            About me
          </h2>
          <SteppedDivider />

          <div className='pixel-panel p-6 sm:p-8 space-y-5 text-[#c8c0b1] leading-relaxed text-base sm:text-[17px]'>
            <p>
              I&apos;m a senior software engineer based in Wichita, KS with a
              track record of leading transformative projects across .NET,
              TypeScript, React, and C++, with a recent focus on building AI
              systems. To me, coding is a craft, and I strive to maximize output
              -- using the latest innovations -- while creating clean,
              maintainable code.
            </p>
            <p>
              Over the years I&apos;ve built custom CRM systems, full UI
              component libraries, data-driven AI systems, deployment platforms,
              and full-stack applications across industries — from banking to
              satellite analytics.
            </p>
            <p>
              Outside of work I enjoy exploring new technologies and goofing
              around with my two kids.
            </p>

            {/* Core Stack chips */}
            <div className='pt-4 border-t border-[#2e2a23]'>
              <p className='font-pixel-ui text-[10px] tracking-[0.2em] uppercase text-[#857d6e] mb-3'>
                Core Toolkit
              </p>
              <div className='flex flex-wrap gap-2.5'>
                {CORE_STACK.map((tech) => (
                  <span
                    key={tech}
                    className='pixel-chip px-3 py-1 font-pixel-ui text-[11px] tracking-wide text-[#f3efe6]'
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Work / Experience */}
        <section
          id='experience'
          className='max-w-3xl mx-auto px-6 sm:px-10 py-24 sm:py-28 scroll-mt-20'
        >
          <p className='font-pixel-ui text-[11px] tracking-[0.22em] uppercase text-[#857d6e] mb-2'>
            02 // Work
          </p>
          <h2 className='font-pixel-display text-4xl sm:text-5xl font-bold text-[#f3efe6] tracking-[-0.01em]'>
            Experience
          </h2>
          <SteppedDivider />

          <div className='space-y-6'>
            {resumeData.experience.map((job) => {
              const isCurrent = job.period.includes('Present');
              return (
                <article
                  key={`${job.role}-${job.company}`}
                  className='pixel-card overflow-hidden'
                >
                  {/* Retro window-strip header */}
                  <div className='flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 py-2.5 bg-[#191714] border-b border-[#2e2a23]'>
                    <div className='flex items-center gap-2.5'>
                      <span
                        aria-hidden
                        className={`inline-block w-2 h-2 shrink-0 ${
                          isCurrent ? 'bg-[#6dd6a2]' : 'bg-[#5e5648]'
                        }`}
                      />
                      <span className='font-pixel-ui text-[11px] tracking-wider text-[#b5ad9d]'>
                        {job.company}
                      </span>
                    </div>
                    <span className='font-pixel-ui text-[10px] tracking-wider text-[#857d6e]'>
                      {job.period}
                    </span>
                  </div>

                  {/* Role & bullets */}
                  <div className='p-5 sm:p-6'>
                    <h3 className='font-pixel-display text-2xl font-semibold text-[#f3efe6] leading-snug'>
                      {job.role}
                    </h3>
                    <ul className='mt-4 space-y-2.5'>
                      {job.bullets.map((bullet, i) => (
                        <li
                          key={i}
                          className='text-[#b5ad9d] text-sm sm:text-[15px] leading-relaxed flex gap-3'
                        >
                          <span
                            aria-hidden
                            className='inline-block w-1.5 h-1.5 bg-[#f0b44c] mt-[0.55rem] shrink-0'
                          />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Footer */}
        <footer className='border-t-2 border-[#2a2620] mt-8 py-12 px-6 sm:px-10'>
          <div className='flex flex-col sm:flex-row items-center justify-between gap-6 text-sm text-[#857d6e]'>
            <p className='font-pixel-ui text-[11px] tracking-wider'>
              © {new Date().getFullYear()} MATT STUCKY
            </p>
            <div className='flex flex-wrap items-center justify-center gap-6'>
              <a
                href='https://www.linkedin.com/in/matt-stucky-66166339/'
                target='_blank'
                rel='noopener noreferrer'
                className='inline-flex items-center gap-2 font-pixel-ui text-xs tracking-wider text-[#b5ad9d] hover:text-[#f0b44c] transition-colors'
              >
                <PixelLinkedInIcon />
                LinkedIn
              </a>
              <a
                href='https://github.com/mnstucky'
                target='_blank'
                rel='noopener noreferrer'
                className='inline-flex items-center gap-2 font-pixel-ui text-xs tracking-wider text-[#b5ad9d] hover:text-[#f0b44c] transition-colors'
              >
                <PixelGitHubIcon />
                GitHub
              </a>
              <Link
                href='/terminal'
                className='inline-flex items-center gap-1.5 font-pixel-ui text-xs tracking-wider text-[#6dd6a2] hover:text-[#f3efe6] transition-colors'
              >
                <PixelTerminalIcon />
                Terminal
              </Link>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
