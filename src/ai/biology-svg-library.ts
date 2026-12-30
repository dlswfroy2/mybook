export interface CuratedBiologyDiagram {
  id: string;
  keywords: RegExp;
  titleBn: string;
  labelsSummary: string;
  svg: string;
}

const SVG_WRAP = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 230" width="380" height="230" fill="none"><rect width="380" height="230" fill="#FFFFFF" stroke="none"/><defs><marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#000000"/></marker></defs>${body}</svg>`;

export const CURATED_BIOLOGY_DIAGRAMS: CuratedBiologyDiagram[] = [
  {
    id: 'metaphase-spindle',
    keywords: /মেটাফেজ|প্রোমেটাফেজ|বিষুবীয়|metaphase|prometaphase/i,
    titleBn: 'মাইটোসিসের মেটাফেজ পর্যায়',
    labelsSummary: 'A = স্পিন্ডল তন্তু (আকর্ষণ তন্তু), B = বিষুবীয় অঞ্চলে বিন্যস্ত ক্রোমোজোম, C = সেন্ট্রোমিয়ার, D = মেরু অঞ্চল',
    svg: SVG_WRAP(`
      <ellipse cx="190" cy="115" rx="66" ry="82" stroke="#000000" stroke-width="1.35"/>
      <circle cx="190" cy="38" r="2.5" fill="#000000"/>
      <circle cx="190" cy="192" r="2.5" fill="#000000"/>
      <path d="M190,40 Q138,115 190,190 M190,40 Q162,115 190,190 M190,40 L190,190 M190,40 Q218,115 190,190 M190,40 Q242,115 190,190" stroke="#000000" stroke-width="0.8" stroke-dasharray="3,2"/>
      <!-- Equator dashed line -->
      <line x1="124" y1="115" x2="256" y2="115" stroke="#000000" stroke-width="0.75" stroke-dasharray="4,3"/>
      <!-- Chromosomes aligned at equator -->
      <path d="M150,100 L156,115 L150,130 M160,100 L156,115 L160,130" stroke="#000000" stroke-width="2.1" stroke-linecap="round"/>
      <circle cx="156" cy="115" r="2.5" fill="#000000"/>
      <path d="M178,98 L184,115 L178,132 M188,98 L184,115 L188,132" stroke="#000000" stroke-width="2.1" stroke-linecap="round"/>
      <circle cx="184" cy="115" r="2.5" fill="#000000"/>
      <path d="M206,100 L212,115 L206,130 M216,100 L212,115 L216,130" stroke="#000000" stroke-width="2.1" stroke-linecap="round"/>
      <circle cx="212" cy="115" r="2.5" fill="#000000"/>
      <!-- Pointers -->
      <line x1="90" y1="76" x2="156" y2="82" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="74" y="80" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">A</text>
      <line x1="292" y1="104" x2="218" y2="106" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="298" y="108" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">B</text>
      <line x1="292" y1="128" x2="215" y2="116" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="298" y="132" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">C</text>
      <line x1="90" y1="40" x2="186" y2="38" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="74" y="44" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">D</text>
    `),
  },
  {
    id: 'meiosis-crossing-over',
    keywords: /মিয়োসিস|ক্রসিং\s*ওভার|কায়াজমা|বাইভ্যালেন্ট|সিন্যাপসিস|meiosis|crossing/i,
    titleBn: 'মিয়োসিস ও ক্রসিং ওভার',
    labelsSummary: 'চিত্র-A: হোমোলোগাস ক্রোমোজোম জোড় (বাইভ্যালেন্ট); চিত্র-B: নন-সিস্টার ক্রোমাটিডের X-আকৃতির কায়াজমা (P) ও অংশ বিনিময় (Q)',
    svg: SVG_WRAP(`
      <!-- চিত্র-A: Homologous chromosomes pairing -->
      <path d="M68,46 L68,176 M76,46 L76,176" stroke="#000000" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="72" cy="92" r="3.5" fill="#FFFFFF" stroke="#000000" stroke-width="1.3"/>
      <path d="M104,46 L104,176 M112,46 L112,176" stroke="#000000" stroke-width="1.6" stroke-dasharray="4,2" stroke-linecap="round"/>
      <circle cx="108" cy="92" r="3.5" fill="#FFFFFF" stroke="#000000" stroke-width="1.3"/>
      <text x="72" y="204" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-A</text>

      <!-- চিত্র-B: Chiasma / Crossing over -->
      <path d="M216,46 L216,176" stroke="#000000" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M224,46 L224,104 L260,140 L260,176" stroke="#000000" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M260,46 L260,104 L224,140 L224,176" stroke="#000000" stroke-width="1.6" stroke-dasharray="4,2" stroke-linecap="round"/>
      <path d="M268,46 L268,176" stroke="#000000" stroke-width="1.6" stroke-dasharray="4,2" stroke-linecap="round"/>
      <circle cx="220" cy="82" r="3.5" fill="#FFFFFF" stroke="#000000" stroke-width="1.3"/>
      <circle cx="264" cy="82" r="3.5" fill="#FFFFFF" stroke="#000000" stroke-width="1.3"/>
      <line x1="304" y1="122" x2="246" y2="122" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="310" y="126" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">P</text>
      <line x1="304" y1="162" x2="264" y2="162" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="310" y="166" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">Q</text>
      <text x="226" y="204" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-B</text>
    `),
  },
  {
    id: 'mitosis-anaphase-telophase',
    keywords: /মাইটোসিস|অ্যানাফেজ|টেলোফেজ|ক্রোমোজোম|স্পিন্ডল|mitosis|anaphase|telophase|কোষ\s*বিভাজন/i,
    titleBn: 'মাইটোসিস অ্যানাফেজ ও টেলোফেজ পর্যায়',
    labelsSummary: 'চিত্র-A (অ্যানাফেজ): A = অপত্য ক্রোমোজোম (V/L/J/I আকৃতি), B = স্পিন্ডল তন্তু; চিত্র-B (টেলোফেজ): C = নিউক্লিয়ার এনভেলাপ, D = নিউক্লিওলাস',
    svg: SVG_WRAP(`
      <!-- চিত্র-A: অ্যানাফেজ (Anaphase) -->
      <ellipse cx="100" cy="108" rx="56" ry="74" stroke="#000000" stroke-width="1.3"/>
      <circle cx="100" cy="40" r="2.2" fill="#000000"/>
      <circle cx="100" cy="176" r="2.2" fill="#000000"/>
      <path d="M100,42 Q64,108 100,174 M100,42 Q82,108 100,174 M100,42 L100,174 M100,42 Q118,108 100,174 M100,42 Q136,108 100,174" stroke="#000000" stroke-width="0.75" stroke-dasharray="3,2"/>
      <!-- Top pole daughter chromosomes (V, L, J) -->
      <path d="M84,68 L77,83 M84,68 L91,82" stroke="#000000" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M100,62 L95,78 M100,62 L106,75" stroke="#000000" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M116,68 L110,82 M116,68 L122,76" stroke="#000000" stroke-width="2.1" stroke-linecap="round"/>
      <!-- Bottom pole daughter chromosomes -->
      <path d="M84,148 L77,133 M84,148 L91,134" stroke="#000000" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M100,154 L95,138 M100,154 L106,141" stroke="#000000" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M116,148 L110,134 M116,148 L122,140" stroke="#000000" stroke-width="2.1" stroke-linecap="round"/>
      <line x1="36" y1="68" x2="75" y2="74" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="23" y="72" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">A</text>
      <line x1="36" y1="114" x2="68" y2="112" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="23" y="118" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">B</text>
      <text x="82" y="206" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-A</text>

      <!-- চিত্র-B: টেলোফেজ (Telophase) -->
      <path d="M235,34 C205,34 195,62 204,88 C210,104 210,112 204,128 C195,154 205,182 235,182 C265,182 275,154 266,128 C260,112 260,104 266,88 C275,62 265,34 235,34 Z" stroke="#000000" stroke-width="1.3"/>
      <!-- Top daughter nucleus -->
      <circle cx="235" cy="66" r="20" stroke="#000000" stroke-width="1.15" stroke-dasharray="4,2"/>
      <circle cx="235" cy="66" r="5" fill="#000000"/>
      <path d="M222,62 Q230,54 242,60 M224,74 Q236,78 247,68" stroke="#000000" stroke-width="0.9"/>
      <!-- Bottom daughter nucleus -->
      <circle cx="235" cy="150" r="20" stroke="#000000" stroke-width="1.15" stroke-dasharray="4,2"/>
      <circle cx="235" cy="150" r="5" fill="#000000"/>
      <path d="M222,146 Q230,138 242,144 M224,158 Q236,162 247,152" stroke="#000000" stroke-width="0.9"/>
      <line x1="205" y1="108" x2="265" y2="108" stroke="#000000" stroke-width="1.0" stroke-dasharray="3,2"/>
      <line x1="306" y1="54" x2="255" y2="60" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="311" y="58" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">C</text>
      <line x1="306" y1="146" x2="242" y2="150" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="311" y="150" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">D</text>
      <text x="217" y="206" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-B</text>
    `),
  },
  {
    id: 'mitochondria-chloroplast',
    keywords: /মাইটোকন্ড্রিয়া|ক্লোরোপ্লাস্ট|ক্রিস্টি|থাইলাকয়েড|গ্রানা|mitochondri|chloroplast|অক্সিসোম/i,
    titleBn: 'মাইটোকন্ড্রিয়া ও ক্লোরোপ্লাস্ট',
    labelsSummary: 'চিত্র-X (মাইটোকন্ড্রিয়া): A = বহিঃস্তর, B = ক্রিস্টি; চিত্র-Y (ক্লোরোপ্লাস্ট): C = গ্রানা/থাইলাকয়েড, D = স্ট্রোমা',
    svg: SVG_WRAP(`
      <!-- চিত্র-X: Mitochondrion -->
      <path d="M55,62 C40,62 32,85 32,110 C32,135 40,158 55,158 L135,158 C150,158 158,135 158,110 C158,85 150,62 135,62 Z" stroke="#000000" stroke-width="1.4"/>
      <path d="M56,70 C44,70 40,90 40,110 C40,130 44,150 56,150 L70,150 L70,122 C70,117 78,117 78,122 L78,150 L94,150 L94,116 C94,111 102,111 102,116 L102,150 L118,150 L118,124 C118,119 126,119 126,124 L126,150 L134,150 C145,150 150,130 150,110 C150,90 145,70 134,70 L122,70 L122,96 C122,101 114,101 114,96 L114,70 L98,70 L98,98 C98,103 90,103 90,98 L90,70 L74,70 L74,94 C74,99 66,99 66,94 L66,70 Z" stroke="#000000" stroke-width="1.15"/>
      <circle cx="84" cy="108" r="1.5" fill="#000000"/><circle cx="108" cy="106" r="1.5" fill="#000000"/><circle cx="60" cy="112" r="1.5" fill="#000000"/>
      <line x1="20" y1="54" x2="42" y2="70" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="10" y="54" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">A</text>
      <line x1="98" y1="184" x2="98" y2="140" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="94" y="198" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">B</text>
      <text x="78" y="216" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-X</text>

      <!-- চিত্র-Y: Chloroplast -->
      <ellipse cx="275" cy="110" rx="72" ry="48" stroke="#000000" stroke-width="1.4"/>
      <ellipse cx="275" cy="110" rx="65" ry="41" stroke="#000000" stroke-width="1.05"/>
      <!-- Grana stacks -->
      <rect x="230" y="88" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="230" y="94" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="230" y="100" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="230" y="106" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="266" y="82" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="266" y="88" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="266" y="94" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="266" y="100" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="300" y="96" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="300" y="102" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="300" y="108" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <rect x="300" y="114" width="22" height="5" rx="2" stroke="#000000" stroke-width="1.05"/>
      <!-- Stroma lamellae -->
      <line x1="252" y1="96" x2="266" y2="90" stroke="#000000" stroke-width="1.0"/>
      <line x1="288" y1="102" x2="300" y2="104" stroke="#000000" stroke-width="1.0"/>
      <line x1="252" y1="108" x2="300" y2="116" stroke="#000000" stroke-width="1.0"/>
      <line x1="277" y1="44" x2="277" y2="80" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="272" y="38" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">C</text>
      <line x1="275" y1="184" x2="275" y2="134" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="270" y="198" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">D</text>
      <text x="257" y="216" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-Y</text>
    `),
  },
  {
    id: 'plant-cell-diagram',
    keywords: /উদ্ভিদ\s*কোষ|প্রাণী\s*কোষ|কোষপ্রাচীর|গহ্বর|সাইটোপ্লাজম|নিউক্লিয়াস|plant\s*cell|animal\s*cell/i,
    titleBn: 'আদর্শ উদ্ভিদ কোষ',
    labelsSummary: 'A = কোষপ্রাচীর, B = কোষ গহ্বর, C = নিউক্লিয়াস, D = ক্লোরোপ্লাস্ট',
    svg: SVG_WRAP(`
      <!-- Outer cell wall hexagon-like -->
      <polygon points="130,32 250,32 292,82 292,158 250,198 130,198 88,158 88,82" stroke="#000000" stroke-width="1.6"/>
      <polygon points="134,40 246,40 282,86 282,154 246,190 134,190 98,154 98,86" stroke="#000000" stroke-width="1.1"/>
      <!-- Large central vacuole -->
      <path d="M126,68 C115,68 112,86 112,115 C112,146 118,166 138,166 C165,166 205,162 212,138 C218,116 205,72 175,68 Z" stroke="#000000" stroke-width="1.2"/>
      <!-- Nucleus -->
      <circle cx="242" cy="108" r="24" stroke="#000000" stroke-width="1.2"/>
      <circle cx="242" cy="108" r="8" fill="#000000"/>
      <!-- Chloroplasts -->
      <ellipse cx="145" cy="52" rx="14" ry="6" stroke="#000000" stroke-width="1.05"/>
      <ellipse cx="235" cy="166" rx="14" ry="6" stroke="#000000" stroke-width="1.05"/>
      <!-- Mitochondrion -->
      <ellipse cx="146" cy="178" rx="15" ry="7" stroke="#000000" stroke-width="1.05"/>
      <path d="M135,178 L157,178" stroke="#000000" stroke-width="0.9" stroke-dasharray="2,2"/>
      <!-- Pointers -->
      <line x1="48" y1="68" x2="96" y2="82" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="34" y="72" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">A</text>
      <line x1="48" y1="122" x2="124" y2="122" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="34" y="126" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">B</text>
      <line x1="330" y1="108" x2="266" y2="108" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="336" y="112" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">C</text>
      <line x1="330" y1="166" x2="250" y2="166" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="336" y="170" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">D</text>
    `),
  },
  {
    id: 'kidney-nephron',
    keywords: /বৃক্ক|নেফ্রন|কিডনি|রেনাল|গ্লোমেরুলাস|বোম্যানস|পেলভিস|kidney|nephron|রেচন/i,
    titleBn: 'মানব বৃক্ক (লম্বচ্ছেদ) ও নেফ্রন',
    labelsSummary: 'চিত্র-Q (বৃক্ক): A = কর্টেক্স, B = মেডুলা/পিরামিড, C = পেলভিস, D = ইউরেটার',
    svg: SVG_WRAP(`
      <!-- Bean-shaped kidney outline -->
      <path d="M185,30 C130,30 105,72 105,115 C105,158 130,198 185,198 C222,198 242,175 242,150 C242,135 224,130 224,115 C224,100 242,95 242,80 C242,52 222,30 185,30 Z" stroke="#000000" stroke-width="1.45"/>
      <path d="M184,42 C142,42 120,76 120,115 C120,154 142,186 184,186 C206,186 218,170 218,150" stroke="#000000" stroke-width="1.0" stroke-dasharray="3,2"/>
      <!-- Renal pyramids -->
      <polygon points="155,62 178,78 164,92" stroke="#000000" stroke-width="1.1"/>
      <polygon points="134,94 166,102 162,120 132,114" stroke="#000000" stroke-width="1.1"/>
      <polygon points="136,134 166,128 172,146 146,154" stroke="#000000" stroke-width="1.1"/>
      <polygon points="164,166 184,150 198,162 180,178" stroke="#000000" stroke-width="1.1"/>
      <!-- Renal pelvis & ureter -->
      <path d="M178,94 C196,104 202,110 224,110 L254,196 M182,138 C198,128 202,124 224,124 L242,196" stroke="#000000" stroke-width="1.25"/>
      <!-- Pointers -->
      <line x1="65" y1="68" x2="122" y2="74" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="50" y="72" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">A</text>
      <line x1="65" y1="110" x2="136" y2="110" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="50" y="114" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">B</text>
      <line x1="294" y1="112" x2="210" y2="116" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="300" y="116" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">C</text>
      <line x1="294" y1="176" x2="246" y2="176" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="300" y="180" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">D</text>
      <text x="166" y="218" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-Q</text>
    `),
  },
  {
    id: 'leaf-stomata-transpiration',
    keywords: /পত্ররন্ধ্র|প্রস্বেদন|পাতা|রক্ষীকোষ|stomata|transpiration|সালোকসংশ্লেষণ/i,
    titleBn: 'পাতার প্রস্বেদন ও পত্ররন্ধ্র',
    labelsSummary: 'চিত্র-A: পাতা থেকে পানি বাষ্পাকারে (X) নির্গমন; চিত্র-B: পত্ররন্ধ্র (Y = রক্ষীকোষ, Z = রন্ধ্র)',
    svg: SVG_WRAP(`
      <!-- চিত্র-A: Leaf transpiration -->
      <path d="M90,56 C55,82 48,132 90,164 C132,132 125,82 90,56 Z" stroke="#000000" stroke-width="1.35"/>
      <line x1="90" y1="58" x2="90" y2="184" stroke="#000000" stroke-width="1.2"/>
      <path d="M90,85 L70,74 M90,108 L65,94 M90,132 L68,118 M90,85 L110,74 M90,108 L115,94 M90,132 L112,118" stroke="#000000" stroke-width="0.95"/>
      <path d="M78,52 L70,32 M90,48 L90,26 M102,52 L110,32" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="78" y="20" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">X</text>
      <text x="72" y="206" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-A</text>

      <!-- চিত্র-B: Stomata -->
      <path d="M250,58 C232,58 224,84 224,112 C224,140 232,166 250,166 C260,166 262,150 258,135 C254,122 254,102 258,89 C262,74 260,58 250,58 Z" stroke="#000000" stroke-width="1.3"/>
      <path d="M294,58 C312,58 320,84 320,112 C320,140 312,166 294,166 C284,166 282,150 286,135 C290,122 290,102 286,89 C282,74 284,58 294,58 Z" stroke="#000000" stroke-width="1.3"/>
      <!-- Guard cell nuclei & chloroplasts -->
      <circle cx="240" cy="112" r="5" fill="#000000"/>
      <circle cx="304" cy="112" r="5" fill="#000000"/>
      <circle cx="238" cy="84" r="2.2" stroke="#000000" stroke-width="1"/>
      <circle cx="238" cy="140" r="2.2" stroke="#000000" stroke-width="1"/>
      <circle cx="306" cy="84" r="2.2" stroke="#000000" stroke-width="1"/>
      <circle cx="306" cy="140" r="2.2" stroke="#000000" stroke-width="1"/>
      <line x1="186" y1="88" x2="232" y2="94" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="172" y="92" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">Y</text>
      <line x1="348" y1="112" x2="274" y2="112" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="352" y="116" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">Z</text>
      <text x="255" y="206" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-B</text>
    `),
  },
  {
    id: 'blood-cells',
    keywords: /রক্তকণিকা|লোহিত|শ্বেত|অণুচক্রিকা|রক্ত|rbc|wbc|platelet/i,
    titleBn: 'মানব রক্তের কণিকাসমূহ',
    labelsSummary: 'চিত্র-A = লোহিত রক্তকণিকা, চিত্র-B = শ্বেত রক্তকণিকা, চিত্র-C = অণুচক্রিকা',
    svg: SVG_WRAP(`
      <!-- চিত্র-A: RBC -->
      <circle cx="72" cy="108" r="34" stroke="#000000" stroke-width="1.35"/>
      <circle cx="72" cy="108" r="16" stroke="#000000" stroke-width="1.0" stroke-dasharray="3,2"/>
      <text x="54" y="176" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-A</text>

      <!-- চিত্র-B: WBC with multi-lobed nucleus -->
      <path d="M188,68 C164,68 152,86 154,108 C156,134 166,148 190,148 C214,148 228,132 226,106 C224,82 212,68 188,68 Z" stroke="#000000" stroke-width="1.35"/>
      <path d="M174,94 C168,94 166,106 174,110 C180,114 184,104 190,104 C196,104 196,118 206,116 C214,114 212,98 204,96 C198,94 194,100 188,98 C182,96 180,94 174,94 Z" fill="#000000"/>
      <text x="172" y="176" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-B</text>

      <!-- চিত্র-C: Platelets -->
      <polygon points="282,94 294,86 304,96 298,108 284,106" stroke="#000000" stroke-width="1.25"/>
      <polygon points="310,104 322,96 330,108 320,120 308,114" stroke="#000000" stroke-width="1.25"/>
      <polygon points="288,118 302,114 308,128 294,134 282,126" stroke="#000000" stroke-width="1.25"/>
      <text x="288" y="176" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-C</text>
    `),
  },
  {
    id: 'dna-helix',
    keywords: /ডিএনএ|dna|ক্রোমোজোম|নিউক্লিক|অ্যাডেনিন|থাইমিন|অনুলিপন|বংশগতি/i,
    titleBn: 'DNA-এর ডাবল হেলিক্স গঠন',
    labelsSummary: 'A = ফসফেট-শর্করা মেরুদণ্ড, B = নাইট্রোজেন ক্ষারক যুগল (A-T / G-C), C = হাইড্রোজেন বন্ধন',
    svg: SVG_WRAP(`
      <!-- Double Helix Strands -->
      <path d="M140,26 C140,56 230,66 230,96 C230,126 140,136 140,166 C140,186 180,198 205,208" stroke="#000000" stroke-width="2.0"/>
      <path d="M230,26 C230,56 140,66 140,96 C140,126 230,136 230,166 C230,186 190,198 165,208" stroke="#000000" stroke-width="2.0"/>
      <!-- Base pair rungs -->
      <line x1="152" y1="44" x2="218" y2="44" stroke="#000000" stroke-width="1.3"/>
      <line x1="168" y1="58" x2="202" y2="58" stroke="#000000" stroke-width="1.3"/>
      <line x1="152" y1="96" x2="218" y2="96" stroke="#000000" stroke-width="1.3"/>
      <line x1="166" y1="114" x2="204" y2="114" stroke="#000000" stroke-width="1.3"/>
      <line x1="154" y1="146" x2="216" y2="146" stroke="#000000" stroke-width="1.3"/>
      <line x1="144" y1="166" x2="226" y2="166" stroke="#000000" stroke-width="1.3"/>
      <line x1="156" y1="184" x2="214" y2="184" stroke="#000000" stroke-width="1.3"/>
      <!-- Pointers -->
      <line x1="88" y1="48" x2="142" y2="48" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="72" y="52" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">A</text>
      <line x1="286" y1="96" x2="222" y2="96" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="292" y="100" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">B</text>
      <line x1="88" y1="146" x2="178" y2="146" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="72" y="150" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">C</text>
    `),
  },
  {
    id: 'neuron-cell',
    keywords: /নিউরন|স্নায়ু|ডেনড্রাইট|অ্যাক্সন|মায়োলিন|সিন্যাপস|neuron/i,
    titleBn: 'আদর্শ নিউরনের গঠন',
    labelsSummary: 'A = ডেনড্রাইট, B = কোষদেহ ও নিউক্লিয়াস, C = অ্যাক্সন ও মায়োলিন সিথ, D = প্রান্তীয় ব্রাশ',
    svg: SVG_WRAP(`
      <!-- Soma (cell body) -->
      <path d="M96,84 L74,64 M90,104 L62,100 M92,124 L68,142 M112,78 L112,52 M128,84 L148,66" stroke="#000000" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M94,84 C84,96 86,120 98,130 C112,140 134,132 142,116 L274,116 M94,84 C108,74 132,80 142,102 L274,102" stroke="#000000" stroke-width="1.3"/>
      <circle cx="114" cy="108" r="12" stroke="#000000" stroke-width="1.15"/>
      <circle cx="114" cy="108" r="4.5" fill="#000000"/>
      <!-- Myelin sheaths -->
      <rect x="154" y="96" width="32" height="26" rx="6" fill="#FFFFFF" stroke="#000000" stroke-width="1.2"/>
      <rect x="194" y="96" width="32" height="26" rx="6" fill="#FFFFFF" stroke="#000000" stroke-width="1.2"/>
      <rect x="234" y="96" width="32" height="26" rx="6" fill="#FFFFFF" stroke="#000000" stroke-width="1.2"/>
      <!-- Axon terminals -->
      <path d="M274,109 L302,88 M274,109 L306,109 M274,109 L302,130" stroke="#000000" stroke-width="1.2"/>
      <circle cx="304" cy="87" r="2.2" fill="#000000"/><circle cx="308" cy="109" r="2.2" fill="#000000"/><circle cx="304" cy="131" r="2.2" fill="#000000"/>
      <!-- Pointers -->
      <line x1="48" y1="60" x2="72" y2="66" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="34" y="64" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">A</text>
      <line x1="114" y1="170" x2="114" y2="124" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="109" y="184" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">B</text>
      <line x1="210" y1="62" x2="210" y2="94" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="205" y="56" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">C</text>
      <line x1="336" y1="109" x2="312" y2="109" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="342" y="113" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">D</text>
    `),
  },
  {
    id: 'simple-permanent-tissue',
    keywords: /প্যারেনকাইমা|কোলেনকাইমা|স্ক্লেরেনকাইমা|সরল\s*স্থায়ী\s*টিস্যু|ভাজক\s*টিস্যু|parenchyma|collenchyma|sclerenchyma/i,
    titleBn: 'উদ্ভিদের সরল স্থায়ী টিস্যু',
    labelsSummary: 'চিত্র-E = প্যারেনকাইমা টিস্যু (পাতলা প্রাচীর ও আন্তঃকোষীয় ফাঁক), চিত্র-F = কোলেনকাইমা টিস্যু (কোণায় পুরু প্রাচীর), চিত্র-G = স্ক্লেরেনকাইমা টিস্যু (লিগনিনযুক্ত পুরু প্রাচীর ও গহ্বর)',
    svg: SVG_WRAP(`
      <!-- চিত্র-E: Parenchyma -->
      <circle cx="46" cy="92" r="16" stroke="#000000" stroke-width="1.2"/>
      <circle cx="78" cy="92" r="16" stroke="#000000" stroke-width="1.2"/>
      <circle cx="62" cy="120" r="16" stroke="#000000" stroke-width="1.2"/>
      <circle cx="94" cy="120" r="16" stroke="#000000" stroke-width="1.2"/>
      <circle cx="46" cy="92" r="3" fill="#000000"/><circle cx="78" cy="92" r="3" fill="#000000"/>
      <circle cx="62" cy="120" r="3" fill="#000000"/><circle cx="94" cy="120" r="3" fill="#000000"/>
      <text x="52" y="166" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-E</text>

      <!-- চিত্র-F: Collenchyma -->
      <polygon points="168,72 192,72 204,92 192,112 168,112 156,92" stroke="#000000" stroke-width="2.2"/>
      <polygon points="204,92 228,92 240,112 228,132 204,132 192,112" stroke="#000000" stroke-width="2.2"/>
      <polygon points="168,112 192,112 204,132 192,152 168,152 156,132" stroke="#000000" stroke-width="2.2"/>
      <circle cx="180" cy="92" r="3.5" fill="#000000"/><circle cx="216" cy="112" r="3.5" fill="#000000"/><circle cx="180" cy="132" r="3.5" fill="#000000"/>
      <text x="176" y="178" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-F</text>

      <!-- চিত্র-G: Sclerenchyma -->
      <polygon points="292,74 316,74 328,94 316,114 292,114 280,94" stroke="#000000" stroke-width="3.2"/>
      <polygon points="304,88 310,88 313,94 310,100 304,100 301,94" stroke="#000000" stroke-width="1.0"/>
      <polygon points="328,94 352,94 364,114 352,134 328,134 316,114" stroke="#000000" stroke-width="3.2"/>
      <polygon points="340,108 346,108 349,114 346,120 340,120 337,114" stroke="#000000" stroke-width="1.0"/>
      <polygon points="292,114 316,114 328,134 316,154 292,154 280,134" stroke="#000000" stroke-width="3.2"/>
      <polygon points="304,128 310,128 313,134 310,140 304,140 301,134" stroke="#000000" stroke-width="1.0"/>
      <text x="304" y="178" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-G</text>
    `),
  },
  {
    id: 'xylem-phloem-tissue',
    keywords: /জাইলেম|ফ্লোয়েম|সিভনল|সঙ্গীকোষ|ট্রাকিড|ভেসেল|জটিল\s*স্থায়ী\s*টিস্যু|পরিবহন\s*টিস্যু|xylem|phloem/i,
    titleBn: 'উদ্ভিদের পরিবহন টিস্যু (জাইলেম ও ফ্লোয়েম)',
    labelsSummary: 'চিত্র-A (জাইলেম): A = ভেসেল/ট্রাকিড, B = জাইলেম প্যারেনকাইমা; চিত্র-B (ফ্লোয়েম): C = সিভনল ও সিভপ্লেট, D = সঙ্গীকোষ',
    svg: SVG_WRAP(`
      <!-- চিত্র-A: Xylem -->
      <rect x="64" y="42" width="34" height="138" stroke="#000000" stroke-width="1.4"/>
      <path d="M64,62 Q81,70 98,62 M64,86 Q81,94 98,86 M64,110 Q81,118 98,110 M64,134 Q81,142 98,134 M64,158 Q81,166 98,158" stroke="#000000" stroke-width="1.1"/>
      <rect x="104" y="56" width="22" height="36" stroke="#000000" stroke-width="1.15"/><circle cx="115" cy="74" r="3.5" fill="#000000"/>
      <rect x="104" y="96" width="22" height="36" stroke="#000000" stroke-width="1.15"/><circle cx="115" cy="114" r="3.5" fill="#000000"/>
      <line x1="32" y1="58" x2="64" y2="68" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="18" y="62" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">A</text>
      <line x1="154" y1="74" x2="126" y2="74" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="158" y="78" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">B</text>
      <text x="72" y="206" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-A</text>

      <!-- চিত্র-B: Phloem (Sieve tube + Companion cell) -->
      <rect x="242" y="42" width="34" height="138" stroke="#000000" stroke-width="1.4"/>
      <line x1="242" y1="88" x2="276" y2="88" stroke="#000000" stroke-width="1.5" stroke-dasharray="3,2"/>
      <line x1="242" y1="136" x2="276" y2="136" stroke="#000000" stroke-width="1.5" stroke-dasharray="3,2"/>
      <rect x="276" y="48" width="24" height="60" stroke="#000000" stroke-width="1.2"/><circle cx="288" cy="78" r="4" fill="#000000"/>
      <rect x="276" y="112" width="24" height="60" stroke="#000000" stroke-width="1.2"/><circle cx="288" cy="142" r="4" fill="#000000"/>
      <line x1="208" y1="88" x2="242" y2="88" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="194" y="92" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">C</text>
      <line x1="332" y1="142" x2="300" y2="142" stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>
      <text x="338" y="146" font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000">D</text>
      <text x="250" y="206" font-family="sans-serif" font-size="12" font-weight="bold" fill="#000000">চিত্র-B</text>
    `),
  },
];


export function findCuratedBiologyDiagram(
  description: string,
  excludeIds?: Set<string>
): CuratedBiologyDiagram | null {
  const text = String(description || '');
  if (!text.trim()) return null;
  for (const item of CURATED_BIOLOGY_DIAGRAMS) {
    if (excludeIds?.has(item.id)) continue;
    if (item.keywords.test(text)) {
      return item;
    }
  }
  return null;
}
