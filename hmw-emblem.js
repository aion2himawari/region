(() => {
  const createCuteSunflower = (size = 96) => `
    <svg class="cute-sunflower-svg" width="${size}" height="${size}" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="hmwPetal" cx="50%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#fef08a"/>
          <stop offset="65%" stop-color="#facc15"/>
          <stop offset="100%" stop-color="#eab308"/>
        </radialGradient>
        <radialGradient id="hmwCore" cx="40%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#92400e"/>
          <stop offset="70%" stop-color="#78350f"/>
          <stop offset="100%" stop-color="#451a03"/>
        </radialGradient>
      </defs>
      <!-- 双葉 -->
      <path d="M58 96 C40 94, 32 104, 38 112 C48 114, 56 105, 58 96 Z" fill="#4ade80"/>
      <path d="M62 96 C80 94, 88 104, 82 112 C72 114, 64 105, 62 96 Z" fill="#22c55e"/>
      <!-- 外側花びら（12枚） -->
      <g fill="url(#hmwPetal)" stroke="#ca8a04" stroke-width="1">
        ${Array.from({ length: 12 }, (_, i) =>
          `<path d="M60 12 C67 12, 71 26, 60 36 C49 26, 53 12, 60 12 Z" transform="rotate(${i * 30} 60 60)"/>`
        ).join('')}
      </g>
      <!-- 中心の種（顔） -->
      <circle cx="60" cy="60" r="24" fill="url(#hmwCore)" stroke="#fde047" stroke-width="2"/>
      <!-- きらきら目 -->
      <circle cx="51" cy="57" r="3" fill="#fefce8"/>
      <circle cx="52" cy="56" r="1.2" fill="#facc15"/>
      <circle cx="69" cy="57" r="3" fill="#fefce8"/>
      <circle cx="70" cy="56" r="1.2" fill="#facc15"/>
      <!-- ほっぺ -->
      <ellipse cx="46" cy="63" rx="3.5" ry="2" fill="#fb7185" opacity="0.65"/>
      <ellipse cx="74" cy="63" rx="3.5" ry="2" fill="#fb7185" opacity="0.65"/>
      <!-- にっこり口 -->
      <path d="M55 64 Q60 69 65 64" stroke="#fef08a" stroke-width="2.2" stroke-linecap="round" fill="none"/>
    </svg>`;

  const applyEmblem = () => {
    document.querySelectorAll('.cute-sunflower-svg').forEach(svg => {
      const w = Number(svg.getAttribute('width')) || 96;
      svg.outerHTML = createCuteSunflower(w);
    });
  };

  window.addEventListener('DOMContentLoaded', applyEmblem);
})();
