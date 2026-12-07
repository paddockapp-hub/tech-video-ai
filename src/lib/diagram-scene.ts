// =============================================================================
// 3D 인포그래픽 다이어그램 렌더러
// -----------------------------------------------------------------------------
// 유튜브 공학쇼츠(잘좀바바 / 1분 똑똑 스타일)처럼 구조물 단면을 3D 느낌으로 그린다.
//  · 금속 질감 그라디언트 + 외곽선 + 림라이트
//  · 항상 움직이는 부품(피스톤/기어/연기/물결/데이터 펄스)
//  · 라벨 콜아웃(리더 라인 + 칩)
//  · 컷마다 다른 프레이밍(전체 → 파트 확대 → 디테일)
// =============================================================================

export type DiagramKind =
  | "tunnel"
  | "bridge"
  | "engine"
  | "chip"
  | "rocket"
  | "energy"
  | "gears"
  | "graph"
  | "atom"
  | "circuit";

type Rule = [RegExp, DiagramKind];

/** 주제에서 뽑은 콜아웃 라벨 (빈 값이면 다이어그램 기본 라벨 유지) */
export type DiagramLabels = string[];

/** 위에서부터 먼저 매칭되는 규칙이 이긴다 (좁은 주제 → 넓은 주제 순서) */
const RULES: Rule[] = [
  [/터널|해저|지하철|굴착|TBM|침매|배수|하수|수로|땅굴|지하\s?차|지하도/i, "tunnel"],
  [/다리|교량|브릿지|현수교|사장교|교각|고가도로|댐|마천루|빌딩 구조/i, "bridge"],
  [/로켓|노즐|추력|발사체|위성|우주|제트|터빈|항공|비행기|날개|양력|초음속|충격파|드론/i, "rocket"],
  [/배터리|전기차|충전|리튬|전해질|태양광|발전|연료전지|수소|에너지 저장/i, "energy"],
  [/분자|원자|화학|결합|DNA|유전자|세포|단백질|효소|바이러스|미생물|CRISPR|ATP/i, "atom"],
  [/반도체|칩|GPU|CPU|웨이퍼|프로세서|트랜지스터|AI|인공지능|신경망|트랜스포머|어텐션|알고리즘|해시|TCP|메모리|소프트웨어|컴퓨터|쿠버네티스/i, "chip"],
  [/회로|MOSFET|변압기|인버터|전류|저항|전압|무선\s?충전|전자기|패러데이|모터\s?제어|PN\s?접합/i, "circuit"],
  [/엔진|피스톤|실린더|크랭크|흡기|배기|연소|터보|가솔린|디젤/i, "engine"],
  [/기어|변속|클러치|감속|구동|베어링|펌프|압축기|로봇|관절|자동화|기계|차동|디퍼렌셜/i, "gears"],
  [/수학|미적분|함수|그래프|방정식|확률|통계|벡터|행렬|기하|오일러|수능|경제|금리|환율|인플레이션|주가|채권|물리|양자|상대성|중력|파동|열역학|운동량|베르누이|비례|변화율/i, "graph"],
];

export function pickDiagram(text: string): DiagramKind {
  for (const [re, kind] of RULES) if (re.test(text)) return kind;
  return "gears";
}

/**
 * 제목·세부 분야 같은 주제 힌트를 먼저 보고, 힌트가 없으면 문장에서 고른다.
 * 영상 전체가 같은 주제의 다이어그램으로 이어지도록 컷마다 같은 종류를 쓴다.
 */
export function pickDiagramForTopic(topicHints: string, fallback = ""): DiagramKind {
  for (const [re, kind] of RULES) if (re.test(topicHints)) return kind;
  return pickDiagram(fallback);
}

export interface DiagramStyle {
  color: string;
  accent: string;
  /** 이 장면에서 라벨로 강조할 포커스 지점 (720×1280 기준) */
  focus: [number, number];
}

export const DIAGRAM_STYLES: Record<DiagramKind, DiagramStyle> = {
  tunnel: { color: "#38bdf8", accent: "#7dd3fc", focus: [360, 700] },
  bridge: { color: "#22d3ee", accent: "#a5f3fc", focus: [360, 640] },
  engine: { color: "#f59e0b", accent: "#fcd34d", focus: [360, 720] },
  chip: { color: "#34d399", accent: "#6ee7b7", focus: [360, 690] },
  rocket: { color: "#fb7185", accent: "#fecdd3", focus: [360, 760] },
  energy: { color: "#a3e635", accent: "#d9f99d", focus: [360, 700] },
  gears: { color: "#818cf8", accent: "#c7d2fe", focus: [360, 700] },
  graph: { color: "#38bdf8", accent: "#bae6fd", focus: [360, 720] },
  atom: { color: "#2dd4bf", accent: "#99f6e4", focus: [360, 700] },
  circuit: { color: "#f472b6", accent: "#fbcfe8", focus: [360, 740] },
};

// --- 공용 드로잉 헬퍼 --------------------------------------------------------

const FONT = '"Pretendard", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';

/** 주제 라벨이 있으면 그걸, 없으면 다이어그램 고유 부품명을 쓴다 */
function pick(labels: DiagramLabels | undefined, index: number, fallback: string): string {
  const value = labels?.[index]?.trim();
  if (!value) return fallback;
  return value.length > 16 ? value.slice(0, 16) : value;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** 금속 재질 면 */
function metalFace(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 8,
  light = 1
) {
  const grad = ctx.createLinearGradient(x, y, x + w * 0.35, y + h);
  grad.addColorStop(0, `rgba(${240 * light},${248 * light},255,1)`);
  grad.addColorStop(0.35, `rgba(${176 * light},${192 * light},210,1)`);
  grad.addColorStop(0.55, `rgba(${214 * light},${226 * light},240,1)`);
  grad.addColorStop(1, `rgba(${120 * light},${136 * light},156,1)`);
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

/** 3D 두께감: 같은 도형을 오프셋해서 뒤에 깔아준다 */
function extrude(
  ctx: CanvasRenderingContext2D,
  depth: number,
  face: () => void,
  side = "rgba(28,44,64,0.95)"
) {
  ctx.save();
  ctx.translate(depth, depth);
  ctx.fillStyle = side;
  face();
  ctx.restore();
}

/** 화살표 */
function arrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width = 4
) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 14 * Math.cos(angle - 0.4), y2 - 14 * Math.sin(angle - 0.4));
  ctx.lineTo(x2 - 14 * Math.cos(angle + 0.4), y2 - 14 * Math.sin(angle + 0.4));
  ctx.closePath();
  ctx.fill();
}

/** 라벨 콜아웃 (점 → 리더 라인 → 텍스트 칩) */
function callout(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  tx: number,
  ty: number,
  text: string,
  color: string
) {
  ctx.save();
  ctx.font = `700 21px ${FONT}`;
  const textW = ctx.measureText(text).width;
  const padX = 12;
  const boxW = textW + padX * 2;
  const boxH = 34;
  // 확대 컷에서도 라벨이 화면 밖으로 잘리지 않도록 안전 영역에 붙여준다
  const safe = 26;
  const rawX = tx >= 360 ? tx : tx - boxW;
  const boxX = Math.max(safe, Math.min(rawX, 720 - safe - boxW));
  const boxY = Math.max(60, Math.min(ty, 1220));

  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(boxX + (boxX > tx ? 0 : boxW), boxY);
  ctx.stroke();

  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(ax, ay, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  roundRect(ctx, boxX, boxY - boxH / 2, boxW, boxH, 9);
  ctx.fillStyle = "rgba(4,12,24,0.9)";
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = "#eaf4ff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, boxX + boxW / 2, boxY + 1);
  ctx.restore();
}

/** 해수/유체 물결 */
function waves(
  ctx: CanvasRenderingContext2D,
  y: number,
  width: number,
  amp: number,
  t: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= width; x += 8) {
    const yy = y + Math.sin(x * 0.02 + t * 1.6) * amp;
    if (x === 0) ctx.moveTo(x, yy);
    else ctx.lineTo(x, yy);
  }
  ctx.stroke();
  ctx.restore();
}

/** 회전하는 금속 기어 */
function gear(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  teeth: number,
  angle: number,
  color = "rgba(198,212,230,1)"
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  const toothH = radius * 0.22;
  const grad = ctx.createLinearGradient(-radius, -radius, radius, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(0.5, "rgba(120,138,160,1)");
  grad.addColorStop(1, "rgba(226,236,248,1)");
  ctx.fillStyle = grad;

  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.5) / teeth) * Math.PI * 2;
    const a2 = ((i + 1) / teeth) * Math.PI * 2;
    ctx.lineTo(Math.cos(a0) * radius, Math.sin(a0) * radius);
    ctx.lineTo(Math.cos(a1) * (radius + toothH), Math.sin(a1) * (radius + toothH));
    ctx.lineTo(Math.cos(a2) * radius, Math.sin(a2) * radius);
  }
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(18,28,42,0.95)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

// --- 장면들 ------------------------------------------------------------------

/** 해저 터널 단면: 물 + 지층 + 터널 링 + 차량 + 화재 연기 */
function drawTunnel(ctx: CanvasRenderingContext2D, t: number, accent: string, labels?: DiagramLabels) {
  // 지층
  ctx.fillStyle = "rgba(38,52,74,0.9)";
  ctx.fillRect(60, 470, 600, 300);
  ctx.strokeStyle = "rgba(120,150,180,0.25)";
  ctx.lineWidth = 1;
  for (let y = 486; y < 770; y += 26) {
    ctx.beginPath();
    ctx.moveTo(60, y);
    for (let x = 60; x <= 660; x += 40) {
      ctx.lineTo(x, y + Math.sin(x * 0.05 + y) * 4);
    }
    ctx.stroke();
  }

  // 바다
  ctx.fillStyle = "rgba(12,44,78,0.85)";
  ctx.fillRect(60, 300, 600, 170);
  for (let i = 0; i < 4; i++) {
    waves(ctx, 322 + i * 34, 660, 7, t + i * 0.7, accent);
  }

  // 터널 링 (3D 두께)
  const cx = 360;
  const cy = 690;
  const rx = 262;
  const ry = 210;

  extrude(ctx, 22, () => {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + 34, ry + 34, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(20,32,48,1)";
    ctx.fill();
  });

  ctx.beginPath();
  ctx.ellipse(cx, cy, rx + 34, ry + 34, 0, 0, Math.PI * 2);
  const ringGrad = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
  ringGrad.addColorStop(0, "rgba(226,238,250,0.95)");
  ringGrad.addColorStop(0.5, "rgba(138,156,178,0.95)");
  ringGrad.addColorStop(1, "rgba(96,114,136,0.95)");
  ctx.fillStyle = ringGrad;
  ctx.fill();

  // 터널 내부(도로)
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(10,18,30,1)";
  ctx.fill();

  ctx.fillStyle = "rgba(30,44,62,1)";
  ctx.fillRect(cx - rx + 12, cy + 34, rx * 2 - 24, ry - 40);
  ctx.strokeStyle = "rgba(220,232,246,0.55)";
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 22]);
  ctx.beginPath();
  ctx.moveTo(cx - rx + 24, cy + 96);
  ctx.lineTo(cx + rx - 24, cy + 96);
  ctx.stroke();
  ctx.setLineDash([]);

  // 차량
  const carX = cx - 150 + ((t * 70) % 300);
  metalFace(ctx, carX, cy + 58, 86, 34, 7, 0.9);
  ctx.fillStyle = "rgba(60,80,104,1)";
  roundRect(ctx, carX + 16, cy + 46, 54, 16, 5);
  ctx.fill();

  // 화재 + 연기
  const fireY = cy + 44;
  const glow = ctx.createRadialGradient(cx + 96, fireY, 4, cx + 96, fireY, 120);
  glow.addColorStop(0, "rgba(255,190,90,0.95)");
  glow.addColorStop(0.4, "rgba(255,120,40,0.45)");
  glow.addColorStop(1, "rgba(255,80,0,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx + 96, fireY, 120, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 16; i++) {
    const phase = (t * 0.5 + i * 0.37) % 1;
    const sx = cx + 96 + Math.sin(i * 2.1 + t) * 40 * phase;
    const sy = fireY - phase * 210;
    ctx.globalAlpha = (1 - phase) * 0.5;
    ctx.fillStyle = "rgba(196,206,220,1)";
    ctx.beginPath();
    ctx.arc(sx, sy, 12 + phase * 26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 대피 화살표
  const dash = (t * 60) % 40;
  ctx.save();
  ctx.strokeStyle = "rgba(74,222,128,0.95)";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 40 + dash, cy + 150);
  ctx.lineTo(cx + 60 + dash, cy + 150);
  ctx.stroke();
  ctx.restore();

  callout(ctx, cx + 96, fireY - 6, 596, 520, pick(labels, 0, "화재 발생 지점"), "#fca5a5");
  callout(ctx, cx + 40, cy + 150, 556, 940, pick(labels, 1, "대피 경로"), "#4ade80");
  callout(ctx, cx - 150, 360, 96, 300, pick(labels, 2, "해저 40m"), accent);
  callout(ctx, cx - 120, cy + 74, 92, 1010, pick(labels, 3, "차량 정체"), "#93c5fd");
}

/** 사장교/터널형 구조물: 데크 + 주탑 + 케이블 + 하중 */
function drawBridge(ctx: CanvasRenderingContext2D, t: number, accent: string, labels?: DiagramLabels) {
  // 물
  ctx.fillStyle = "rgba(10,38,66,0.9)";
  ctx.fillRect(0, 900, 720, 380);
  for (let i = 0; i < 3; i++) waves(ctx, 940 + i * 46, 720, 9, t + i, accent);

  // 주탑
  extrude(ctx, 18, () => {
    ctx.fillStyle = "rgba(24,38,56,1)";
    ctx.fillRect(320, 300, 80, 600);
  });
  metalFace(ctx, 320, 300, 80, 600, 6, 0.95);
  ctx.fillStyle = "rgba(40,58,80,1)";
  ctx.fillRect(330, 330, 60, 540);

  // 데크
  extrude(ctx, 16, () => {
    ctx.fillStyle = "rgba(24,38,56,1)";
    ctx.fillRect(40, 828, 640, 44);
  });
  metalFace(ctx, 40, 828, 640, 40, 5, 1);

  // 케이블
  ctx.strokeStyle = "rgba(226,238,250,0.85)";
  ctx.lineWidth = 2.4;
  for (let i = 1; i <= 7; i++) {
    const x = 40 + i * 82;
    ctx.beginPath();
    ctx.moveTo(360, 320);
    ctx.lineTo(x, 832);
    ctx.stroke();
    const rx = 700 - i * 82;
    ctx.beginPath();
    ctx.moveTo(360, 320);
    ctx.lineTo(rx + 20, 832);
    ctx.stroke();
  }

  // 하중 화살표 (계속 흐르는 힘)
  for (let i = 0; i < 5; i++) {
    const x = 120 + i * 130;
    const phase = (t * 0.9 + i * 0.2) % 1;
    ctx.globalAlpha = 0.35 + 0.5 * Math.sin(phase * Math.PI);
    arrow(ctx, x, 760, x, 806, "#fbbf24", 4);
    ctx.globalAlpha = 1;
  }

  // 통행 차량
  const carX = ((t * 120) % 720) - 40;
  metalFace(ctx, carX, 800, 64, 26, 6, 0.92);

  callout(ctx, 360, 320, 596, 262, pick(labels, 0, "주탑"), accent);
  callout(ctx, 190, 848, 108, 1010, pick(labels, 1, "케이블 장력"), "#fbbf24");
  callout(ctx, 600, 848, 636, 720, pick(labels, 2, "차량 하중"), "#93c5fd");
}

/** 엔진 실린더 단면: 피스톤 + 크랭크 + 흡기/배기 */
function drawEngine(ctx: CanvasRenderingContext2D, t: number, accent: string, labels?: DiagramLabels) {
  const boreX = 300;
  const boreY = 420;
  const boreW = 240;
  const boreH = 360;

  // 실린더 블록
  extrude(ctx, 22, () => {
    ctx.fillStyle = "rgba(22,34,50,1)";
    ctx.fillRect(boreX - 46, boreY - 40, boreW + 92, boreH + 250);
  });
  metalFace(ctx, boreX - 46, boreY - 40, boreW + 92, boreH + 240, 14, 0.92);

  // 연소실
  ctx.fillStyle = "rgba(12,20,32,1)";
  ctx.fillRect(boreX, boreY, boreW, boreH);

  // 피스톤 (왕복)
  const stroke = (Math.sin(t * 2.4) + 1) / 2;
  const pistonY = boreY + 40 + stroke * 200;
  metalFace(ctx, boreX + 6, pistonY, boreW - 12, 96, 8, 1);
  ctx.fillStyle = "rgba(70,90,116,1)";
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(boreX + 10, pistonY + 62 + i * 10, boreW - 20, 5);
  }

  // 커넥팅 로드 + 크랭크
  const crankX = 420;
  const crankY = 900;
  const crankR = 92;
  const pinX = 420;
  const pinY = pistonY + 96;
  const angle = t * 2.4;
  const handleX = crankX + Math.cos(angle) * crankR;
  const handleY = crankY + Math.sin(angle) * crankR;

  ctx.strokeStyle = "rgba(206,220,238,0.95)";
  ctx.lineWidth = 18;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(pinX, pinY);
  ctx.lineTo(handleX, handleY);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(crankX, crankY, crankR, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(120,138,160,0.9)";
  ctx.lineWidth = 12;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(handleX, handleY, 16, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(226,238,250,1)";
  ctx.fill();

  // 흡기 / 배기 흐름
  const intake = (Math.sin(t * 2.4 - Math.PI / 2) + 1) / 2;
  ctx.globalAlpha = 0.4 + intake * 0.5;
  arrow(ctx, 180, boreY + 60, boreX - 10, boreY + 60, "#60a5fa", 6);
  ctx.globalAlpha = 1;
  ctx.globalAlpha = 0.4 + (1 - intake) * 0.5;
  arrow(ctx, boreX + boreW + 10, boreY + 60, 560, boreY + 60, "#fb7185", 6);
  ctx.globalAlpha = 1;

  // 점화 스파크
  if (stroke > 0.94) {
    const spark = ctx.createRadialGradient(pinX, boreY + 30, 2, pinX, boreY + 30, 90);
    spark.addColorStop(0, "rgba(255,240,180,0.95)");
    spark.addColorStop(1, "rgba(255,140,0,0)");
    ctx.fillStyle = spark;
    ctx.beginPath();
    ctx.arc(pinX, boreY + 30, 90, 0, Math.PI * 2);
    ctx.fill();
  }

  callout(ctx, pinX, pistonY + 40, 596, 470, pick(labels, 0, "피스톤"), accent);
  callout(ctx, 200, boreY + 60, 92, 372, pick(labels, 1, "흡기"), "#60a5fa");
  callout(ctx, handleX, handleY, 596, 990, pick(labels, 2, "크랭크축"), "#fde047");
}

/** 반도체: PCB + 다이 + 데이터 펄스 */
function drawChip(ctx: CanvasRenderingContext2D, t: number, accent: string, labels?: DiagramLabels) {
  // 기판 (아이소메트릭 느낌의 평면)
  extrude(ctx, 26, () => {
    ctx.fillStyle = "rgba(16,40,32,1)";
    roundRect(ctx, 120, 520, 480, 480, 18);
    ctx.fill();
  });
  const board = ctx.createLinearGradient(120, 520, 600, 1000);
  board.addColorStop(0, "rgba(30,84,66,1)");
  board.addColorStop(1, "rgba(14,48,38,1)");
  roundRect(ctx, 120, 520, 480, 480, 18);
  ctx.fillStyle = board;
  ctx.fill();
  ctx.strokeStyle = "rgba(150,255,210,0.3)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // 배선 + 흐르는 펄스
  ctx.strokeStyle = "rgba(120,220,180,0.55)";
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 9; i++) {
    const y = 570 + i * 46;
    ctx.beginPath();
    ctx.moveTo(150, y);
    ctx.lineTo(570, y);
    ctx.stroke();

    const pulseX = 150 + ((t * 260 + i * 70) % 420);
    const pulse = ctx.createRadialGradient(pulseX, y, 1, pulseX, y, 26);
    pulse.addColorStop(0, hexToRgba(accent, 0.95));
    pulse.addColorStop(1, hexToRgba(accent, 0));
    ctx.fillStyle = pulse;
    ctx.beginPath();
    ctx.arc(pulseX, y, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  // 다이
  extrude(ctx, 18, () => {
    ctx.fillStyle = "rgba(40,60,80,1)";
    roundRect(ctx, 250, 640, 220, 220, 10);
    ctx.fill();
  });
  const die = ctx.createLinearGradient(250, 640, 470, 860);
  die.addColorStop(0, "rgba(226,238,250,1)");
  die.addColorStop(0.5, "rgba(150,168,190,1)");
  die.addColorStop(1, "rgba(96,114,136,1)");
  roundRect(ctx, 250, 640, 220, 220, 10);
  ctx.fillStyle = die;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.stroke();

  // 다이 내부 회로 그리드
  ctx.strokeStyle = "rgba(60,80,100,0.6)";
  ctx.lineWidth = 1.2;
  for (let i = 1; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(250 + i * 27, 648);
    ctx.lineTo(250 + i * 27, 852);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(258, 640 + i * 27);
    ctx.lineTo(462, 640 + i * 27);
    ctx.stroke();
  }

  // 방열판 핀
  for (let i = 0; i < 6; i++) {
    const x = 168 + i * 22;
    metalFace(ctx, x, 900, 12, 74, 3, 1);
  }

  callout(ctx, 360, 750, 596, 620, pick(labels, 0, "GPU 다이"), accent);
  callout(ctx, 480, 620, 596, 900, pick(labels, 1, "데이터 펄스"), "#6ee7b7");
  callout(ctx, 240, 940, 120, 1060, pick(labels, 2, "방열판"), "#93c5fd");
}

/** 로켓 노즐: 벨 + 초음속 배기 + 충격 다이아몬드 */
function drawRocket(ctx: CanvasRenderingContext2D, t: number, accent: string, labels?: DiagramLabels) {
  const cx = 360;

  // 연소실 + 노즐
  extrude(ctx, 20, () => {
    ctx.fillStyle = "rgba(24,36,52,1)";
    ctx.beginPath();
    ctx.moveTo(cx - 110, 380);
    ctx.lineTo(cx - 70, 560);
    ctx.lineTo(cx + 70, 560);
    ctx.lineTo(cx + 110, 380);
    ctx.closePath();
    ctx.fill();
  });

  const bell = ctx.createLinearGradient(cx - 110, 380, cx + 110, 560);
  bell.addColorStop(0, "rgba(232,240,252,1)");
  bell.addColorStop(0.45, "rgba(150,168,190,1)");
  bell.addColorStop(1, "rgba(92,110,132,1)");
  ctx.beginPath();
  ctx.moveTo(cx - 110, 380);
  ctx.lineTo(cx - 70, 560);
  ctx.lineTo(cx + 70, 560);
  ctx.lineTo(cx + 110, 380);
  ctx.closePath();
  ctx.fillStyle = bell;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // 노즐 목(좁아지는 부분)
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 96, 470);
  ctx.lineTo(cx + 96, 470);
  ctx.stroke();

  // 배기 플룸
  const plume = ctx.createLinearGradient(cx, 560, cx, 1080);
  plume.addColorStop(0, "rgba(255,240,200,0.95)");
  plume.addColorStop(0.25, "rgba(255,150,60,0.75)");
  plume.addColorStop(1, "rgba(255,80,20,0)");
  ctx.fillStyle = plume;
  ctx.beginPath();
  ctx.moveTo(cx - 68, 560);
  ctx.quadraticCurveTo(cx - 130, 900, cx, 1100);
  ctx.quadraticCurveTo(cx + 130, 900, cx + 68, 560);
  ctx.closePath();
  ctx.fill();

  // 충격 다이아몬드
  for (let i = 0; i < 4; i++) {
    const y = 610 + i * 88 + ((t * 60) % 88);
    if (y > 1040) continue;
    const w = 46 - i * 7;
    ctx.beginPath();
    ctx.ellipse(cx, y, w, 16, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,245,220,0.75)";
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // 압력 화살표
  for (let i = 0; i < 3; i++) {
    const y = 620 + i * 120;
    arrow(ctx, cx - 190, y, cx - 130, y + 24, hexToRgba(accent, 0.8), 4);
    arrow(ctx, cx + 190, y, cx + 130, y + 24, hexToRgba(accent, 0.8), 4);
  }

  callout(ctx, cx, 470, 596, 430, pick(labels, 0, "노즐 목"), accent);
  callout(ctx, cx, 720, 596, 800, pick(labels, 1, "초음속 배기"), "#fcd34d");
  callout(ctx, cx - 120, 400, 96, 336, pick(labels, 2, "연소실"), "#fca5a5");
}

/** 배터리 셀 단면: 층 구조 + 리튬이온 이동 */
function drawEnergy(ctx: CanvasRenderingContext2D, t: number, accent: string, labels?: DiagramLabels) {
  const x = 180;
  const y = 420;
  const w = 360;
  const h = 620;

  extrude(ctx, 22, () => {
    ctx.fillStyle = "rgba(22,34,50,1)";
    roundRect(ctx, x, y, w, h, 26);
    ctx.fill();
  });
  metalFace(ctx, x, y, w, h, 26, 0.95);

  // 내부 층
  const layers = [
    { h: 60, c: "rgba(226,238,250,1)", label: "양극" },
    { h: 34, c: "rgba(120,138,160,1)", label: "분리막" },
    { h: 60, c: "rgba(198,212,230,1)", label: "음극" },
    { h: 34, c: "rgba(120,138,160,1)", label: "분리막" },
  ];
  let ly = y + 90;
  layers.forEach((layer) => {
    ctx.fillStyle = layer.c;
    ctx.fillRect(x + 26, ly, w - 52, layer.h);
    ly += layer.h + 16;
  });

  // 리튬이온 이동 (위아래로 오가는 점)
  for (let i = 0; i < 22; i++) {
    const phase = (Math.sin(t * 2 + i * 0.6) + 1) / 2;
    const px = x + 46 + ((i * 53) % (w - 92));
    const py = y + 120 + phase * 300;
    const glow = ctx.createRadialGradient(px, py, 1, px, py, 14);
    glow.addColorStop(0, hexToRgba(accent, 0.95));
    glow.addColorStop(1, hexToRgba(accent, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, py, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // 전류 흐름
  const flow = (t * 140) % 120;
  ctx.strokeStyle = hexToRgba(accent, 0.9);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x + w - 40, y + 40);
  ctx.lineTo(x + w + 70 + flow * 0.2, y + 40);
  ctx.stroke();

  callout(ctx, x + 40, y + 120, 96, 372, pick(labels, 0, "양극"), accent);
  callout(ctx, x + w - 60, y + 320, 596, 600, pick(labels, 1, "리튬이온 이동"), "#bef264");
  callout(ctx, x + w / 2, y + h - 60, 560, 1010, pick(labels, 2, "전해질"), "#93c5fd");
}

/** 기어 트레인: 맞물린 기어 + 토크 */
function drawGears(ctx: CanvasRenderingContext2D, t: number, accent: string, labels?: DiagramLabels) {
  const cx = 360;
  const cy = 720;

  extrude(ctx, 20, () => {
    gear(ctx, cx - 120, cy - 40, 150, 16, -t * 0.9, "rgba(60,80,104,1)");
  });
  gear(ctx, cx - 120, cy - 40, 150, 16, -t * 0.9);

  extrude(ctx, 16, () => {
    gear(ctx, cx + 170, cy + 130, 96, 12, t * 1.4, "rgba(60,80,104,1)");
  });
  gear(ctx, cx + 170, cy + 130, 96, 12, t * 1.4, "rgba(220,232,246,1)");

  // 회전 방향 화살표
  ctx.save();
  ctx.strokeStyle = hexToRgba(accent, 0.85);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx - 120, cy - 40, 196, -0.6, 0.7);
  ctx.stroke();
  ctx.restore();
  arrow(ctx, cx + 90, cy - 130, cx + 150, cy - 130, hexToRgba(accent, 0.85), 4);

  // 하중
  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.8 + i * 0.33) % 1;
    ctx.globalAlpha = 0.35 + 0.5 * Math.sin(phase * Math.PI);
    arrow(ctx, cx - 320 + i * 40, cy + 420, cx - 240 + i * 40, cy + 340, "#fbbf24", 4);
    ctx.globalAlpha = 1;
  }

  callout(ctx, cx - 120, cy - 40, 100, 430, pick(labels, 0, "구동 기어"), accent);
  callout(ctx, cx + 170, cy + 130, 596, 980, pick(labels, 1, "감속 기어"), "#fcd34d");
  callout(ctx, cx - 30, cy + 100, 600, 780, pick(labels, 2, "맞물림"), "#fca5a5");
}

/** 수학·물리·경제: 좌표축 + 곡선 + 접선 + 적분 면적 */
function drawGraph(ctx: CanvasRenderingContext2D, t: number, accent: string, labels?: DiagramLabels) {
  const ox = 150;
  const oy = 1000;
  const w = 440;
  const h = 500;

  // 좌표 격자
  ctx.save();
  ctx.strokeStyle = "rgba(150,190,230,0.22)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i <= 8; i++) {
    const x = ox + (w * i) / 8;
    ctx.beginPath();
    ctx.moveTo(x, oy - h);
    ctx.lineTo(x, oy);
    ctx.stroke();
    const y = oy - (h * i) / 8;
    ctx.beginPath();
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + w, y);
    ctx.stroke();
  }
  ctx.restore();

  // 곡선 정의 (정규화)
  const curveY = (u: number) => oy - (h * (0.06 + 0.72 * Math.pow(u, 2.05))) - Math.sin(u * 7.4 + t * 0.6) * 12;

  // 적분 면적
  const area = ctx.createLinearGradient(0, oy - h, 0, oy);
  area.addColorStop(0, hexToRgba(accent, 0.34));
  area.addColorStop(1, hexToRgba(accent, 0.02));
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  for (let i = 0; i <= 48; i++) {
    const u = i / 48;
    ctx.lineTo(ox + w * u, curveY(u));
  }
  ctx.lineTo(ox + w, oy);
  ctx.closePath();
  ctx.fillStyle = area;
  ctx.fill();

  // 축
  ctx.strokeStyle = "rgba(226,238,250,0.9)";
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ox + w + 46, oy);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ox, oy - h - 46);
  ctx.stroke();
  arrow(ctx, ox + w + 20, oy, ox + w + 56, oy, "rgba(226,238,250,0.9)", 3.4);
  arrow(ctx, ox, oy - h - 16, ox, oy - h - 56, "rgba(226,238,250,0.9)", 3.4);

  // 곡선
  ctx.beginPath();
  for (let i = 0; i <= 96; i++) {
    const u = i / 96;
    const x = ox + w * u;
    const y = curveY(u);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.stroke();

  // 움직이는 점 + 접선
  const u = 0.18 + ((t * 0.11) % 0.78);
  const px = ox + w * u;
  const py = curveY(u);
  const slope = (curveY(u + 0.01) - curveY(u - 0.01)) / (w * 0.02);
  ctx.save();
  ctx.strokeStyle = "rgba(253,224,71,0.95)";
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 9]);
  ctx.beginPath();
  ctx.moveTo(px - 140, py - slope * 140);
  ctx.lineTo(px + 140, py + slope * 140);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  const glow = ctx.createRadialGradient(px, py, 2, px, py, 34);
  glow.addColorStop(0, "rgba(255,255,255,1)");
  glow.addColorStop(0.4, hexToRgba(accent, 0.9));
  glow.addColorStop(1, hexToRgba(accent, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(px, py, 34, 0, Math.PI * 2);
  ctx.fill();

  // 수식 카드
  ctx.save();
  ctx.font = `700 34px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const fx = ox + w * 0.5;
  const fy = curveY(0.5) - 96;
  ctx.strokeStyle = "rgba(0,0,0,0.75)";
  ctx.lineWidth = 8;
  ctx.strokeText("y = f(x)", fx, fy);
  ctx.fillStyle = "#eaf6ff";
  ctx.fillText("y = f(x)", fx, fy);
  ctx.restore();

  callout(ctx, px, py, 596, 612, pick(labels, 0, "접선 = 변화율"), "#fde047");
  callout(ctx, ox + w * 0.72, oy - 140, 596, 1012, pick(labels, 1, "적분 면적"), accent);
  callout(ctx, ox - 6, oy - h - 6, 130, 476, pick(labels, 2, "최댓값"), "#93c5fd");
}

/** 화학·생명: 원자핵 + 전자 궤도 + 화학 결합 */
function drawAtom(ctx: CanvasRenderingContext2D, t: number, accent: string, labels?: DiagramLabels) {
  const cx = 360;
  const cy = 700;

  // 궤도 3개
  const orbits = [0, Math.PI / 3, -Math.PI / 3];
  orbits.forEach((rot, i) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.strokeStyle = hexToRgba(accent, 0.4);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 300 - i * 22, 128 - i * 10, 0, 0, Math.PI * 2);
    ctx.stroke();

    const a = t * (1.1 + i * 0.35) + i * 2.1;
    const ex = Math.cos(a) * (300 - i * 22);
    const ey = Math.sin(a) * (128 - i * 10);
    const glow = ctx.createRadialGradient(ex, ey, 1, ex, ey, 26);
    glow.addColorStop(0, "rgba(255,255,255,0.95)");
    glow.addColorStop(0.35, hexToRgba(accent, 0.9));
    glow.addColorStop(1, hexToRgba(accent, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ex, ey, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ex, ey, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // 원자핵 (양성자/중성자 뭉치)
  const nucleons: [number, number, number, string][] = [
    [-26, -18, 34, "rgba(248,113,113,1)"],
    [24, -22, 32, "rgba(148,163,184,1)"],
    [-6, 18, 32, "rgba(148,163,184,1)"],
    [30, 20, 30, "rgba(248,113,113,1)"],
    [2, -2, 36, "rgba(251,191,36,1)"],
  ];
  const halo = ctx.createRadialGradient(cx, cy, 20, cx, cy, 170);
  halo.addColorStop(0, hexToRgba(accent, 0.5));
  halo.addColorStop(1, hexToRgba(accent, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, 170, 0, Math.PI * 2);
  ctx.fill();

  nucleons.forEach(([dx, dy, r, color]) => {
    const grad = ctx.createRadialGradient(cx + dx - r * 0.3, cy + dy - r * 0.4, r * 0.2, cx + dx, cy + dy, r);
    grad.addColorStop(0, "rgba(255,255,255,0.95)");
    grad.addColorStop(1, color);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(8,16,28,0.5)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  });

  // 결합하는 주변 원자
  const bonds: [number, number][] = [
    [cx - 250, cy - 230],
    [cx + 250, cy + 210],
  ];
  bonds.forEach(([bx, by], i) => {
    ctx.strokeStyle = "rgba(226,238,250,0.7)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx + (bx < cx ? -46 : 46), cy + (by < cy ? -40 : 40));
    ctx.lineTo(bx, by);
    ctx.stroke();

    const g = ctx.createRadialGradient(bx - 10, by - 12, 4, bx, by, 62);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(0.35, i === 0 ? "rgba(96,165,250,0.9)" : "rgba(74,222,128,0.9)");
    g.addColorStop(1, i === 0 ? "rgba(30,64,120,0.9)" : "rgba(20,70,50,0.9)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, 62, 0, Math.PI * 2);
    ctx.fill();
  });

  callout(ctx, cx + 16, cy - 6, 596, 560, pick(labels, 0, "원자핵"), accent);
  callout(ctx, cx + 210, cy + 92, 596, 948, pick(labels, 1, "전자 궤도"), "#7dd3fc");
  callout(ctx, cx - 150, cy - 150, 96, 512, pick(labels, 2, "화학 결합"), "#a7f3d0");
}

/** 전기전자: 회로 루프 + 배터리·저항·커패시터 + 흐르는 전류 */
function drawCircuit(ctx: CanvasRenderingContext2D, t: number, accent: string, labels?: DiagramLabels) {
  const x0 = 190;
  const y0 = 560;
  const x1 = 530;
  const y1 = 900;

  // 기판
  extrude(ctx, 26, () => {
    ctx.fillStyle = "rgba(30,26,44,1)";
    roundRect(ctx, 110, 470, 500, 520, 22);
    ctx.fill();
  });
  const board = ctx.createLinearGradient(110, 470, 610, 990);
  board.addColorStop(0, "rgba(38,34,58,1)");
  board.addColorStop(1, "rgba(18,16,30,1)");
  roundRect(ctx, 110, 470, 500, 520, 22);
  ctx.fillStyle = board;
  ctx.fill();
  ctx.strokeStyle = hexToRgba(accent, 0.35);
  ctx.lineWidth = 2;
  ctx.stroke();

  // 회로 루프
  const loop: [number, number][] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  ctx.strokeStyle = hexToRgba(accent, 0.55);
  ctx.lineWidth = 9;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(loop[0][0], loop[0][1]);
  for (let i = 1; i <= 4; i++) {
    const p = loop[i % 4];
    ctx.lineTo(p[0], p[1]);
  }
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 3;
  ctx.stroke();

  // 전류 입자 (루프 둘레를 따라 이동)
  const segLen = x1 - x0;
  const perim = segLen * 4;
  for (let i = 0; i < 14; i++) {
    let d = (t * 260 + (perim * i) / 14) % perim;
    let px = x0;
    let py = y0;
    if (d < segLen) {
      px = x0 + d;
      py = y0;
    } else if (d < segLen * 2) {
      px = x1;
      py = y0 + (d - segLen);
    } else if (d < segLen * 3) {
      px = x1 - (d - segLen * 2);
      py = y1;
    } else {
      px = x0;
      py = y1 - (d - segLen * 3);
    }
    const g = ctx.createRadialGradient(px, py, 1, px, py, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, hexToRgba(accent, 0.95));
    g.addColorStop(1, hexToRgba(accent, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // 배터리 (좌측)
  metalFace(ctx, 96, 690, 96, 128, 10, 1);
  ctx.strokeStyle = "rgba(20,30,44,0.9)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(120, 730);
  ctx.lineTo(168, 730);
  ctx.moveTo(144, 706);
  ctx.lineTo(144, 754);
  ctx.stroke();
  ctx.fillStyle = "rgba(20,30,44,0.9)";
  ctx.fillRect(120, 784, 48, 6);

  // 저항 (상단 지그재그)
  ctx.strokeStyle = "rgba(226,238,250,0.95)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  const ry = y0;
  ctx.moveTo(280, ry);
  for (let i = 0; i < 6; i++) {
    ctx.lineTo(290 + i * 14, ry + (i % 2 === 0 ? -26 : 26));
  }
  ctx.lineTo(380, ry);
  ctx.stroke();

  // 커패시터 (우측)
  metalFace(ctx, x1 - 16, 700, 32, 60, 6, 1);
  metalFace(ctx, x1 - 16, 776, 32, 60, 6, 0.9);

  // IC 칩 (하단)
  extrude(ctx, 10, () => {
    ctx.fillStyle = "rgba(40,52,70,1)";
    roundRect(ctx, 290, y1 - 42, 140, 84, 8);
    ctx.fill();
  });
  metalFace(ctx, 290, y1 - 52, 140, 84, 8, 0.95);
  ctx.fillStyle = "rgba(30,40,56,0.9)";
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(300 + i * 26, y1 + 20, 12, 16);
  }

  callout(ctx, 96, 754, 96, 606, pick(labels, 0, "전원 (DC)"), "#fbbf24");
  callout(ctx, 330, y0 - 26, 596, 566, pick(labels, 1, "저항 = 전류 제한"), accent);
  callout(ctx, x1, 768, 596, 962, pick(labels, 2, "커패시터"), "#93c5fd");
}

function hexToRgba(hex: string, alpha: number): string {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  const num = parseInt(full, 16);
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

export function drawDiagram(
  ctx: CanvasRenderingContext2D,
  kind: DiagramKind,
  t: number,
  accent: string,
  labels?: DiagramLabels
) {
  ctx.save();
  ctx.lineJoin = "round";
  switch (kind) {
    case "tunnel":
      drawTunnel(ctx, t, accent, labels);
      break;
    case "bridge":
      drawBridge(ctx, t, accent, labels);
      break;
    case "engine":
      drawEngine(ctx, t, accent, labels);
      break;
    case "chip":
      drawChip(ctx, t, accent, labels);
      break;
    case "rocket":
      drawRocket(ctx, t, accent, labels);
      break;
    case "energy":
      drawEnergy(ctx, t, accent, labels);
      break;
    case "graph":
      drawGraph(ctx, t, accent, labels);
      break;
    case "atom":
      drawAtom(ctx, t, accent, labels);
      break;
    case "circuit":
      drawCircuit(ctx, t, accent, labels);
      break;
    default:
      drawGears(ctx, t, accent, labels);
  }
  ctx.restore();
}
