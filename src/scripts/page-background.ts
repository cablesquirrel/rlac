import { AstroError } from "astro/errors";

interface LetterPosition {
  x: number;
  y: number;
  letter: string;
}

interface LetterInstance extends LetterPosition {
  timestamp: number;
  fadeout: number;
}

/**
 * PageBackground class
 */
class PageBackground {
  private LETTER_FADE_DURATION: [number, number] = [2, 7]; // Seconds
  private LETTER_WIDTH = 17;
  private LETTER_HEIGHT = 35;
  private TEXT = '10';
  private FRAME_INTERVAL = 1000 / 30; // Milliseconds

  private baseCanvas: HTMLCanvasElement;
  private overlayCanvas: HTMLCanvasElement;

  private baseCtx: CanvasRenderingContext2D;
  private overlayCtx: CanvasRenderingContext2D;
  
  private width = 0;
  private height = 0;

  private lastFrame = 0;
  private frameRequest: number | null = null;

  private letterInstances: LetterInstance[] = [];

  private primaryRgb: string;

  /**
   * Initializes the background on the page.
   * @param baseCanvas - The base canvas element. Used for static letters.
   * @param overlayCanvas - The overlay canvas element. Used for animated letters.
   */
  constructor(baseCanvas: HTMLCanvasElement, overlayCanvas: HTMLCanvasElement) {
    // Get 2D context for both canvases
    const baseCtx = baseCanvas.getContext('2d');
    const overlayCtx = overlayCanvas.getContext('2d');

    // If either context is null, throw an error
    if(!baseCtx || !overlayCtx) {
      throw new AstroError('Unable to get 2D context.');
    }

    this.baseCanvas = baseCanvas;
    this.overlayCanvas = overlayCanvas;
    this.baseCtx = baseCtx;
    this.overlayCtx = overlayCtx;

    // Set the primary color to the first color in the theme
    this.primaryRgb = window.getComputedStyle(document.documentElement).getPropertyValue('--primary-rgb').trim();

    this.resizeBackground();
  }

  /**
   * Draws the static letters and picks the letters to animate.
   */
  private initBackground = () => {
    const letters = Math.ceil(this.width / this.LETTER_WIDTH);
    const lines = Math.ceil(this.height / this.LETTER_HEIGHT);

    // Resizing a canvas resets its context, so the text styles are set again here
    this.baseCtx.font = '28px Geist Mono';
    this.baseCtx.textAlign = 'start';
    this.baseCtx.textBaseline = 'top';
    this.baseCtx.fillStyle = 'rgba(255, 255, 255, 0.01)';

    this.overlayCtx.font = 'bold 28px Geist Mono';
    this.overlayCtx.textAlign = 'start';
    this.overlayCtx.textBaseline = 'top';
    this.overlayCtx.shadowBlur = 16;

    // Loop through the canvas and draw the text
    for (let i = 0; i < lines; i++) {
      for (let j = 0; j < letters; j++) {
        this.baseCtx.fillText(
          this.TEXT[j % this.TEXT.length],
          j * this.LETTER_WIDTH,
          i * this.LETTER_HEIGHT
        );
      }
    }

    // Animate three letters for every four lines
    const count = Math.round(lines * 0.75);
    this.letterInstances = Array.from({ length: count }, this.createLetter);

    // Make the base canvas visible
    this.baseCanvas.style.opacity = '1';
  }

  /**
   * Creates an animated letter at a random position in the grid.
   */
  private createLetter = (): LetterInstance => {
    const column = Math.floor(Math.random() * Math.ceil(this.width / this.LETTER_WIDTH));
    const line = Math.floor(Math.random() * Math.ceil(this.height / this.LETTER_HEIGHT));

    // Some number between LETTER_FADE_DURATION[0] and LETTER_FADE_DURATION[1] (in seconds)
    const [min, max] = this.LETTER_FADE_DURATION;
    const now = Date.now();

    return {
      x: column * this.LETTER_WIDTH,
      y: line * this.LETTER_HEIGHT,
      letter: this.TEXT[column % this.TEXT.length],
      timestamp: now,
      fadeout: now + (min + Math.random() * (max - min)) * 1000
    };
  }

  /**
   * Simple sine easing function. Used for fading in and out letters.
   * @param timestamp - The current timestamp.
   * @param start - The start timestamp of a letter.
   * @param end - The end timestamp of a letter.
   */
  private easeInOutSine = (timestamp: number, start: number, end: number) => {
    const totalDuration = end - start;
    
    // If the current timestamp is before the start, return 0
    if (timestamp < start) {
      return 0;
    }
    
    // If the current timestamp is after the end, return 0
    if (timestamp > end) {
      const elapsedAfterEnd = timestamp - end;
      const progressAfterEnd = elapsedAfterEnd / (totalDuration / 2);
      
      return Math.sin(progressAfterEnd * Math.PI);
    }
    
    const progress = (timestamp - start) / totalDuration;
    
    return Math.max(0, 0.5 - 0.5 * Math.cos(progress * Math.PI));
  }

  /**
   * Redraws the overlay canvas and animates the letters.
   */
  private redrawBackground = (frameTime: number) => {
    this.frameRequest = requestAnimationFrame(this.redrawBackground);

    // Cap the frame rate. The 1ms tolerance absorbs jitter in the frame timing.
    if (frameTime - this.lastFrame < this.FRAME_INTERVAL - 1) return;
    this.lastFrame = frameTime;

    // Clear the overlay canvas
    this.overlayCtx.clearRect(0, 0, this.width, this.height);

    const now = Date.now();

    for (const [i, letter] of this.letterInstances.entries()) {
      if (letter.fadeout >= now) continue;

      const alpha = this.easeInOutSine(now, letter.timestamp, letter.fadeout);

      // The letter has faded out, so replace it with a new one
      if (alpha <= 0) {
        this.letterInstances[i] = this.createLetter();
        continue;
      }

      this.overlayCtx.fillStyle = `rgba(${this.primaryRgb}, ${alpha})`;
      this.overlayCtx.shadowColor = `rgba(${this.primaryRgb}, ${alpha})`;
      this.overlayCtx.fillText(letter.letter, letter.x, letter.y);
    }
  }

  /**
   * Starts or stops the letter animation. The static letters stay visible either way.
   */
  public setAnimated = (animated: boolean) => {
    if (animated && this.frameRequest === null) {
      this.frameRequest = requestAnimationFrame(this.redrawBackground);
    } else if (!animated && this.frameRequest !== null) {
      cancelAnimationFrame(this.frameRequest);
      this.frameRequest = null;
      this.overlayCtx.clearRect(0, 0, this.width, this.height);
    }
  }

  /**
   * Resizes the background canvases to match their CSS size, which follows the viewport.
   */
  public resizeBackground = () => {
    const width = this.baseCanvas.clientWidth;
    const height = this.baseCanvas.clientHeight;

    // Mobile browsers fire resize events when their toolbars collapse
    if (width === this.width && height === this.height) return;

    this.width = width;
    this.height = height;

    for (const canvas of [this.baseCanvas, this.overlayCanvas]) {
      canvas.width = width;
      canvas.height = height;
    }

    this.initBackground();
  }
}

/**
 * Loads the Geist Mono font. We have to do this asynchronously because the font is not preloaded.
 */
async function loadFont() {
  const font = new FontFace('Geist Mono', 'url(/fonts/GeistMono.woff2)');

  await font.load();
  
  document.fonts.add(font);
}

/**
 * First loads the Geist Mono font, then initializes the background.
 */
async function initializeBackground() {
  await loadFont();

  const canvas = document.getElementById('bg-canvas') as HTMLCanvasElement;
  const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;

  const background = new PageBackground(canvas, overlayCanvas);

  let resizeTimeout: ReturnType<typeof setTimeout> | undefined;

  window.addEventListener('resize', () => {
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(background.resizeBackground, 150);
  });

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  background.setAnimated(!reducedMotion.matches);
  reducedMotion.addEventListener('change', () => background.setAnimated(!reducedMotion.matches));
}

initializeBackground();