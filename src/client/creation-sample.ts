export const jacketSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 620">
<defs>
  <linearGradient id="canvas" x1="0" x2=".95" y2=".13">
    <stop stop-color="#b8ab97"/><stop offset=".09" stop-color="#e9dfcf"/><stop offset=".27" stop-color="#f8f1e6"/><stop offset=".61" stop-color="#ece2d1"/><stop offset=".84" stop-color="#dcd0be"/><stop offset="1" stop-color="#b5a894"/>
  </linearGradient>
  <linearGradient id="fold"><stop stop-color="#766653" stop-opacity=".6"/><stop offset=".5" stop-color="#f6efde" stop-opacity=".4"/><stop offset="1" stop-color="#fff9ef" stop-opacity="0"/></linearGradient>
  <linearGradient id="wine" x2=".4" y2="1">
    <stop stop-color="#3d0f18"/><stop offset=".28" stop-color="#812739"/><stop offset=".78" stop-color="#531522"/><stop offset="1" stop-color="#380e1b"/>
  </linearGradient>
  <pattern id="cord" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-15)"><path d="M1 0v4" stroke="#be8190" opacity=".25"/></pattern>
  <pattern id="weave" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0l3 3" stroke="#635438" opacity=".12"/></pattern>
  <radialGradient id="stud" cx=".36" cy=".23" r=".82"><stop stop-color="#f8f3df"/><stop offset=".3" stop-color="#948369"/><stop offset=".83" stop-color="#584c3a"/><stop offset="1" stop-color="#ccbda3"/></radialGradient>
  <filter id="soft"><feGaussianBlur stdDeviation="4"/></filter>
  <path id="arm" d="M121 109Q91 120 78 185L33 379Q25 407 30 431L20 502L86 516L114 419L151 260L157 147Z"/>
  <path id="body" d="M213 68L119 109Q159 177 126 278L113 491Q110 513 118 524L121 547Q296 567 479 547L482 524Q490 512 487 491L474 278Q441 177 481 109L387 68Z"/>
  <g id="sleeve">
    <use href="#arm" fill="url(#canvas)" stroke="#b3a591" stroke-width="2"/>
    <use href="#arm" fill="url(#weave)"/>
    <path d="M27 452l68 13M44 458Q67 374 82 280T116 126" fill="none" stroke="#a69b8c" stroke-width="2"/>
    <path d="M41 490Q60 401 78 281T112 128" fill="none" stroke="#fff7e7" stroke-width="2" stroke-dasharray="5 2"/>
    <path fill="url(#fold)" d="M64 345l54-126L91 357L43 397l47-15-52 37 49-8-53 30 43-10-38 21-6-44Z"/>
    <path d="M41 386Q79 372 106 335M31 418l47-10-39 19 48-4M97 186L78 338" filter="url(#soft)" fill="none" stroke="#847460" stroke-width="8" opacity=".45"/>
    <path d="M21 497l61 13M28 459l61 13" fill="none" stroke="#a39885" stroke-dasharray="4 2"/>
    <circle cx="65" cy="488" r="5" fill="url(#stud)"/>
  </g>
  <g id="pocket">
    <path d="M142 449l83-86 13 14-84 87z" stroke="#c0b29d" stroke-width="3" fill="url(#canvas)"/>
    <path d="M145 449l80-82m8 10-79 82" fill="none" stroke="#948876" stroke-dasharray="3 2"/>
    <path d="M139 123q28 65 0 148l-8 231M144 275l31 47-27-67 24 20-21-49" fill="none" stroke="#947f61" stroke-width="7" opacity=".29" filter="url(#soft)"/>
    <path d="M145 506l56-23-16 18 77-7-21 11" fill="#81735f" filter="url(#soft)" opacity=".22"/>
    <path d="M181 103Q196 232 134 289M184 106Q201 233 137 289" fill="none" stroke="#b6a997"/>
  </g>
  <g id="lapel">
    <path id="flap" d="M213 59L177 111 241 178 295 125Q243 86 244 59Z"/>
    <use href="#flap" fill="#312115" opacity=".5" filter="url(#soft)" y="6"/>
    <use href="#flap" fill="url(#wine)"/>
    <use href="#flap" fill="url(#cord)"/>
    <path d="M211 70l-28 40 58 62 48-47" fill="none" stroke="#ad6661" stroke-width="1.4" stroke-dasharray="3 2"/>
  </g>
</defs>
<use href="#sleeve"/><use href="#sleeve" transform="translate(600) scale(-1 1)"/>
<use href="#body" fill="url(#canvas)" stroke="#af9f88" stroke-width="2"/>
<use href="#body" fill="url(#weave)"/>
<path d="M116 516q190 17 368 0m-367 4q190 17 368 0m-363 23q176 18 355 0" fill="none" stroke="#ac9f8d" stroke-width="1.7"/>
<use href="#pocket"/><use href="#pocket" transform="translate(600) scale(-1 1)"/>
<path d="M289 112h24v445h-24z" fill="url(#canvas)" stroke="#b7a890"/>
<path d="M300 113v443" stroke="#726254" stroke-width="5"/><path d="M300 113v443" stroke="#e8d4ab" stroke-dasharray="2 2" stroke-width="4"/>
<path d="M306 132v33l-7 2-2-35z" stroke="#5a4d3e" fill="url(#stud)"/>
<path d="M352 211h91v81l-13 12h-68l-10-11Z" fill="url(#canvas)" stroke="#b0a28c" stroke-width="1.5"/>
<path d="M357 222v68l7 9h64l10-9v-69" stroke="#b19678" stroke-dasharray="4 2" fill="none"/>
<path d="M352 215h90" stroke="#675b43" stroke-width="4"/><path d="M352 215h90" stroke="#dec79d" stroke-width="3" stroke-dasharray="2 2"/>
<path d="M213 59q18-31 87-28t87 28l-86 77Z" fill="url(#wine)"/>
<path d="M232 64q64-19 136 0l-67 72Z" fill="#998772"/>
<path d="M274 63h52v22h-52z" fill="#f7eddb"/><text x="300" y="78" text-anchor="middle" font-family="Georgia" font-size="12" fill="#3e3123" letter-spacing="1">RIVE</text>
<use href="#lapel"/><use href="#lapel" transform="translate(600) scale(-1 1)"/>
</svg>`
