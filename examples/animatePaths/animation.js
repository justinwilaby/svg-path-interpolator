let animationFrame;

/**
 * Animates the provided paths on a canvas.
 * @param {number[]} points - A flat array of [x, y, x, y...]
 * @param {HTMLInputElement} scaleXElem - The X scale input
 * @param {HTMLInputElement} scaleYElem - The Y scale input
 * @param {HTMLCanvasElement[]} canvases - An array of two canvases to toggle
 */
export function animatePaths(points, scaleXElem, scaleYElem, canvases) {
  cancelAnimationFrame(animationFrame);

  const len = points.length;
  const fills = ['#459641', '#1C6C87'];
  let k = 0;
  let currentIndex = 0;

  // 1. Find Bounds for Normalization
  let minX = Infinity,
    maxX = -Infinity;
  let minY = Infinity,
    maxY = -Infinity;
  for (let i = 0; i < len; i += 2) {
    const x = points[i];
    const y = points[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  // Avoid division by zero
  const rangeX = maxX - minX || 1;
  const rangeY = maxY - minY || 1;

  let scaleXFactor = 0;
  let scaleYFactor = 0;

  function restart() {
    currentIndex = 0;
    k = 0;
    canvases.forEach((canvas, index) => {
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      canvas.style.zIndex = index === 0 ? '1' : '0';
    });
  }

  scaleXElem.addEventListener('input', (e) => {
    scaleXFactor = parseFloat(e.target.value);
    restart();
  });
  scaleYElem.addEventListener('input', (e) => {
    scaleYFactor = parseFloat(e.target.value);
    restart();
  });

  const pointsPerFrameSlider = document.querySelector('#pointsPerFrame');
  let pointsPerFrame = parseInt(pointsPerFrameSlider.value, 10) || 1;

  pointsPerFrameSlider.addEventListener('input', () => {
    pointsPerFrame = parseInt(pointsPerFrameSlider.value, 10) || 1;
  });

  function tick() {
    // Leave the completed drawing visible until the next frame.
    if (currentIndex === len) {
      restart();
    }

    // Toggle canvas z-index every 16 steps to distribute density
    if (currentIndex > 0 && currentIndex % 16 === 0) {
      const activeCanvas = canvases[k % 2];
      const nextCanvas = canvases[(k + 1) % 2];
      activeCanvas.style.zIndex = '0';
      nextCanvas.style.zIndex = '1';
      k++;
    }

    const currentCanvas = canvases[k % 2];
    const ctx = currentCanvas.getContext('2d');
    // Set color based on current canvas
    ctx.fillStyle = fills[k % 2];

    // Compute how many points to draw this tick
    const step = pointsPerFrame * 2; // each point pair
    const endIdx = Math.min(len, currentIndex + step);
    for (let idx = currentIndex; idx < endIdx; idx += 2) {
      const x = points[idx];
      const y = points[idx + 1];
      const nx = (x - minX) / rangeX;
      const ny = (y - minY) / rangeY;
      const scaleFactorX = 1 + scaleXFactor / 2;
      const scaleFactorY = 1 + scaleYFactor / 2;
      const canvasW = 1280;
      const canvasH = 900;
      const cx = canvasW / 2;
      const cy = canvasH / 2;
      const baseX = nx * canvasW;
      const baseY = ny * canvasH;
      const finalX = cx + (baseX - cx) * scaleFactorX;
      const finalY = cy + (baseY - cy) * scaleFactorY;
      ctx.beginPath();
      ctx.arc(finalX, finalY, 1, 0, Math.PI * 2);
      ctx.fill();
    }
    currentIndex = endIdx;
    // Continue animation
    animationFrame = requestAnimationFrame(tick);
  }

  tick();
}
