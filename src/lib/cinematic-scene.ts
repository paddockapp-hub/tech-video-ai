import * as THREE from "three";

const FRAME_WIDTH = 720;
const FRAME_HEIGHT = 1280;
const FRAME_FONT = '"Inter", "Noto Sans KR", sans-serif';
type EngineeringSceneKind =
  | "foundation"
  | "robotics"
  | "semiconductor"
  | "aircraft"
  | "shockwave"
  | "propeller"
  | "turbine"
  | "engine"
  | "computing"
  | "materials"
  | "mechanism";

const SCENE_MATCHERS: Array<[EngineeringSceneKind, RegExp]> = [
  ["foundation", /말뚝|파일기초|파일 기초|기초공사|기초 공사|천공|지반|아파트|공사장|건설|pile|foundation|construction|drill/i],
  ["robotics", /로봇|로보틱|robot|robotic|협동로봇|매니퓰레이터|manipulator/i],
  ["computing", /트랜스포머|어텐션|신경망|토큰|병렬 연산|메모리 페이징|transformer|self-attention|neural network|token|gpu|cpu|inference|parallel computing/i],
  ["semiconductor", /반도체|웨이퍼|트랜지스터|집적회로|칩|회로|프로세서|semiconductor|wafer|transistor|integrated circuit|microchip|processor|circuit board/i],
  ["shockwave", /초음속|충격파|소닉붐|supersonic|shock wave|sonic boom/i],
  ["propeller", /프로펠러|propeller/i],
  ["aircraft", /항공기|비행기|항공|제트엔진|날개|항공우주|aircraft|airplane|aerospace|jet engine|wing/i],
  ["materials", /배터리|전고체|리튬이온|연료전지|분별증류|전해질|battery|solid.state|lithium.ion|fuel.cell|electrolyte|distillation/i],
  ["turbine", /터빈|풍력|수력|발전기|발전소|풍차|turbine|wind power|hydroelectric|generator|power plant/i],
  ["engine", /자동차|내연기관|엔진|실린더|피스톤|크랭크축|engine|automotive|combustion|cylinder|piston|crankshaft/i],
  ["mechanism", /기어|감속기|펌프|밸브|변속기|토크컨버터|기계장치|gearbox|gear|pump|valve|transmission|mechanism|hydraulic/i],
];

const SCENE_LABELS: Record<EngineeringSceneKind, string> = {
  foundation: "ENGINEERING FILM  /  FOUNDATION",
  robotics: "ENGINEERING FILM  /  ROBOTICS",
  semiconductor: "ENGINEERING FILM  /  SEMICONDUCTOR",
  aircraft: "ENGINEERING FILM  /  AEROSPACE",
  shockwave: "ENGINEERING FILM  /  SUPERSONIC FLOW",
  propeller: "ENGINEERING FILM  /  PROPELLER",
  turbine: "ENGINEERING FILM  /  POWER SYSTEM",
  engine: "ENGINEERING FILM  /  ENGINE",
  computing: "ENGINEERING FILM  /  COMPUTING",
  materials: "ENGINEERING FILM  /  MATERIALS",
  mechanism: "ENGINEERING FILM  /  MECHANISM",
};

const SUBCATEGORY_SCENES: Record<string, EngineeringSceneKind> = {
  "mechanical-automotive": "engine",
  aerospace: "aircraft",
  "electrical-electronics": "semiconductor",
  "robotics-control": "robotics",
  "cs-ai": "computing",
  "chemical-materials": "materials",
  "civil-structural": "foundation",
};

function seededRandom(seedText: string) {
  let seed = 2166136261;
  for (const character of seedText) {
    seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
  }
  seed >>>= 0;
  if (seed === 0) seed = 1;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function classifyScene(text: string, subcategory: string): EngineeringSceneKind {
  return SCENE_MATCHERS.find(([, matcher]) => matcher.test(text))?.[0] ??
    SUBCATEGORY_SCENES[subcategory] ??
    "mechanism";
}

function createSurfaceTexture(color: string, seed: string, detail: "soil" | "concrete" | "steel") {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("3D 재질 텍스처를 만들 수 없습니다.");

  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const random = seededRandom(`${seed}:${detail}`);
  const count = detail === "soil" ? 700 : detail === "concrete" ? 340 : 220;

  for (let index = 0; index < count; index += 1) {
    const x = random() * canvas.width;
    const y = random() * canvas.height;
    const alpha = 0.035 + random() * 0.12;
    context.fillStyle = random() > 0.5
      ? `rgba(255, 245, 225, ${alpha})`
      : `rgba(16, 21, 25, ${alpha})`;
    if (detail === "soil") {
      context.beginPath();
      context.ellipse(x, y, 1 + random() * 4, 1 + random() * 2.5, random() * Math.PI, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillRect(x, y, detail === "steel" ? 32 : 2 + random() * 5, 1 + random() * 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(detail === "steel" ? 2 : 4, 3);
  texture.anisotropy = 4;
  return texture;
}

function createMaterial(
  color: string,
  roughness: number,
  texture?: THREE.Texture,
  metalness = 0,
) {
  return new THREE.MeshStandardMaterial({
    color,
    map: texture,
    roughness,
    metalness,
  });
}

function addBox(
  scene: THREE.Scene | THREE.Group,
  size: THREE.Vector3,
  position: THREE.Vector3,
  material: THREE.Material,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
  mesh.position.copy(position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function addBeam(
  scene: THREE.Scene | THREE.Group,
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  radialSegments = 8,
) {
  const direction = end.clone().sub(start);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, direction.length(), radialSegments),
    material,
  );
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function positionBeam(mesh: THREE.Mesh, start: THREE.Vector3, end: THREE.Vector3) {
  const direction = end.clone().sub(start);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.clone().normalize(),
  );
  mesh.scale.y = direction.length();
}

function createGearGeometry(teeth: number, rootRadius: number, tipRadius: number, depth: number) {
  const shape = new THREE.Shape();
  const toothSteps = teeth * 4;
  for (let step = 0; step < toothSteps; step += 1) {
    const angle = (step / toothSteps) * Math.PI * 2;
    const quadrant = step % 4;
    const radius = quadrant === 1 || quadrant === 2 ? tipRadius : rootRadius;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (step === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, rootRadius * 0.18, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.04, bevelThickness: 0.04 });
}

function wrapCaption(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width <= maxWidth) {
      line = next;
      continue;
    }

    if (line) {
      lines.push(line);
      line = "";
    }

    let chunk = "";
    for (const character of Array.from(word)) {
      const candidate = `${chunk}${character}`;
      if (chunk && context.measureText(candidate).width > maxWidth) {
        lines.push(chunk);
        chunk = character;
      } else {
        chunk = candidate;
      }
    }
    line = chunk;
  }
  if (line) lines.push(line);
  return lines;
}

function fillPolygon(
  context: CanvasRenderingContext2D,
  points: Array<[number, number]>,
  color: string,
) {
  context.fillStyle = color;
  context.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.closePath();
  context.fill();
}

function drawDepthBlock(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  depth: number,
  topColor: string,
  frontColor: string,
  sideColor: string,
) {
  fillPolygon(context, [[x, y], [x + width, y], [x + width + depth * 0.58, y - depth * 0.45], [x + depth * 0.58, y - depth * 0.45]], topColor);
  fillPolygon(context, [[x, y], [x + width, y], [x + width, y + height], [x, y + height]], frontColor);
  fillPolygon(context, [[x + width, y], [x + width + depth * 0.58, y - depth * 0.45], [x + width + depth * 0.58, y + height - depth * 0.45], [x + width, y + height]], sideColor);
}

function drawSteelGear(context: CanvasRenderingContext2D, x: number, y: number, radius: number, teeth: number, angle: number) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.shadowColor = "rgba(10,18,22,0.34)";
  context.shadowBlur = 12;
  const gearGradient = context.createLinearGradient(-radius, -radius, radius, radius);
  gearGradient.addColorStop(0, "#d9c196");
  gearGradient.addColorStop(0.45, "#88775d");
  gearGradient.addColorStop(1, "#4b5150");
  context.fillStyle = gearGradient;
  context.beginPath();
  for (let step = 0; step < teeth * 4; step += 1) {
    const angleAt = (step / (teeth * 4)) * Math.PI * 2;
    const tooth = step % 4 === 1 || step % 4 === 2;
    const pointRadius = tooth ? radius : radius * 0.82;
    const xAt = Math.cos(angleAt) * pointRadius;
    const yAt = Math.sin(angleAt) * pointRadius;
    if (step === 0) context.moveTo(xAt, yAt);
    else context.lineTo(xAt, yAt);
  }
  context.closePath();
  context.fill();
  context.shadowBlur = 0;
  context.strokeStyle = "rgba(239,223,190,0.72)";
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = "#465157";
  context.beginPath();
  context.arc(0, 0, radius * 0.2, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawSoftwareTopic(context: CanvasRenderingContext2D, time: number, sceneKind: EngineeringSceneKind) {
  const background = context.createLinearGradient(0, 0, 0, FRAME_HEIGHT);
  background.addColorStop(0, sceneKind === "aircraft" ? "#a8c0cb" : "#b7c1c0");
  background.addColorStop(0.58, "#d0d1c9");
  background.addColorStop(1, "#77756e");
  context.fillStyle = background;
  context.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);

  const groundY = 850;
  context.fillStyle = "#6b716e";
  context.fillRect(0, groundY, FRAME_WIDTH, FRAME_HEIGHT - groundY);

  const drawLink = (startX: number, startY: number, endX: number, endY: number, width: number, color: string) => {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(endX, endY);
    context.stroke();
  };

  if (sceneKind === "robotics") {
    context.fillStyle = "#3e484b";
    context.fillRect(70, 860, 580, 30);
    context.fillStyle = "#d1a153";
    context.fillRect(242, 802, 104, 58);
    context.fillStyle = "#4a565a";
    context.fillRect(268, 750, 54, 54);
    const phase = time * 0.62;
    const shoulder = { x: 295, y: 750 };
    const elbow = {
      x: shoulder.x + Math.sin(0.45 + Math.sin(phase) * 0.28) * 200,
      y: shoulder.y - Math.cos(0.45 + Math.sin(phase) * 0.28) * 200,
    };
    const wrist = {
      x: elbow.x + Math.sin(-0.7 + Math.sin(phase * 0.76) * 0.34) * 168,
      y: elbow.y - Math.cos(-0.7 + Math.sin(phase * 0.76) * 0.34) * 168,
    };
    drawLink(shoulder.x, shoulder.y, elbow.x, elbow.y, 52, "#c99a4e");
    drawLink(elbow.x, elbow.y, wrist.x, wrist.y, 36, "#d4d7d1");
    for (const joint of [shoulder, elbow, wrist]) {
      context.fillStyle = "#465156";
      context.beginPath();
      context.arc(joint.x, joint.y, 28, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#c8a05d";
      context.beginPath();
      context.arc(joint.x, joint.y, 13, 0, Math.PI * 2);
      context.fill();
    }
    const fingerSpread = Math.sin(time * 1.8) * 5;
    drawLink(wrist.x, wrist.y, wrist.x - 34 - fingerSpread, wrist.y - 42, 10, "#485459");
    drawLink(wrist.x, wrist.y, wrist.x + 34 + fingerSpread, wrist.y - 42, 10, "#485459");
    context.fillStyle = "#bbc2bd";
    context.fillRect(475, 792, 74, 58);
  } else if (sceneKind === "semiconductor") {
    const wafer = { x: 238, y: 636, radius: 185 };
    context.fillStyle = "#47545a";
    context.beginPath();
    context.ellipse(wafer.x, wafer.y + 22, wafer.radius, wafer.radius * 0.82, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#597587";
    context.beginPath();
    context.ellipse(wafer.x, wafer.y, wafer.radius, wafer.radius * 0.82, 0, 0, Math.PI * 2);
    context.fill();
    context.save();
    context.beginPath();
    context.ellipse(wafer.x, wafer.y, wafer.radius - 6, wafer.radius * 0.82 - 6, 0, 0, Math.PI * 2);
    context.clip();
    context.strokeStyle = "rgba(228,231,221,0.68)";
    context.lineWidth = 2;
    for (let offset = -150; offset <= 150; offset += 38) {
      context.beginPath();
      context.moveTo(wafer.x + offset, wafer.y - 175);
      context.lineTo(wafer.x + offset, wafer.y + 175);
      context.moveTo(wafer.x - 175, wafer.y + offset);
      context.lineTo(wafer.x + 175, wafer.y + offset);
      context.stroke();
    }
    context.restore();
    context.fillStyle = "#38474a";
    context.fillRect(400, 572, 238, 195);
    context.fillStyle = "#b7854c";
    context.fillRect(431, 596, 176, 147);
    context.fillStyle = "#526c78";
    context.fillRect(452, 615, 134, 108);
    context.strokeStyle = "#d4d4c9";
    context.lineWidth = 5;
    for (let pin = 0; pin < 8; pin += 1) {
      const offset = 445 + pin * 20;
      context.beginPath();
      context.moveTo(offset, 590);
      context.lineTo(offset, 575);
      context.moveTo(offset, 748);
      context.lineTo(offset, 763);
      context.stroke();
    }
    const pulseX = 440 + ((time * 92) % 158);
    context.fillStyle = "#eee4c6";
    context.beginPath();
    context.arc(pulseX, 682, 7, 0, Math.PI * 2);
    context.fill();
  } else if (sceneKind === "aircraft" || sceneKind === "shockwave" || sceneKind === "propeller") {
    context.fillStyle = "rgba(244,246,240,0.55)";
    context.beginPath();
    context.ellipse(520, 390, 190, 64, 0, 0, Math.PI * 2);
    context.ellipse(248, 470, 160, 52, 0, 0, Math.PI * 2);
    context.fill();
    context.save();
    context.translate(360, 610);
    context.rotate(Math.sin(time * 0.48) * 0.035);
    context.fillStyle = "#d6d9d4";
    context.beginPath();
    context.moveTo(-265, -15);
    context.lineTo(-45, -15);
    context.lineTo(-142, -140);
    context.lineTo(-108, -153);
    context.lineTo(10, -20);
    context.lineTo(210, -18);
    context.quadraticCurveTo(266, -4, 210, 14);
    context.lineTo(10, 20);
    context.lineTo(-108, 153);
    context.lineTo(-142, 140);
    context.lineTo(-45, 15);
    context.lineTo(-265, 15);
    context.closePath();
    context.fill();
    context.fillStyle = "#50636a";
    context.fillRect(-18, -12, 118, 24);
    context.fillStyle = "#718791";
    context.fillRect(-188, -9, 44, 18);
    if (sceneKind === "propeller") {
      for (const x of [-136, 136]) {
        context.save();
        context.translate(x, 0);
        context.fillStyle = "rgba(74,86,91,0.2)";
        context.beginPath();
        context.arc(0, 0, 46, 0, Math.PI * 2);
        context.fill();
        context.rotate(time * 2.4);
        drawLink(0, -42, 0, 42, 5, "#4a565b");
        drawLink(-36, 21, 36, -21, 5, "#4a565b");
        context.restore();
      }
    } else {
      context.fillStyle = "#596b72";
      context.fillRect(-48, -30, 30, 52);
      context.fillRect(92, -30, 30, 52);
    }

    if (sceneKind === "shockwave") {
      context.strokeStyle = "rgba(103,206,222,0.75)";
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(-310, -260);
      context.lineTo(198, 0);
      context.lineTo(-310, 260);
      context.stroke();
      context.strokeStyle = "rgba(103,206,222,0.32)";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(-342, -286);
      context.lineTo(198, 0);
      context.lineTo(-342, 286);
      context.stroke();
    }
    context.restore();
  } else if (sceneKind === "turbine") {
    context.fillStyle = "#586366";
    context.beginPath();
    context.moveTo(320, 420);
    context.lineTo(402, 420);
    context.lineTo(454, 860);
    context.lineTo(270, 860);
    context.closePath();
    context.fill();
    context.save();
    context.translate(360, 410);
    context.rotate(time * 0.72);
    context.fillStyle = "#e0e3db";
    for (let blade = 0; blade < 3; blade += 1) {
      context.rotate(Math.PI * 2 / 3);
      context.beginPath();
      context.moveTo(-15, 0);
      context.lineTo(15, 0);
      context.lineTo(20, -214);
      context.lineTo(-8, -252);
      context.closePath();
      context.fill();
    }
    context.restore();
    context.fillStyle = "#d0a153";
    context.beginPath();
    context.arc(360, 410, 28, 0, Math.PI * 2);
    context.fill();
  } else if (sceneKind === "computing") {
    const layers = [172, 360, 548];
    const nodes = [-1, 0, 1, 2].map((row) => 570 + row * 74);
    for (let layer = 0; layer < layers.length - 1; layer += 1) {
      for (let source = 0; source < nodes.length; source += 1) {
        for (let target = 0; target < nodes.length; target += 1) {
          drawLink(layers[layer], nodes[source], layers[layer + 1], nodes[target], 2, "rgba(89,104,104,0.42)");
        }
      }
    }
    layers.forEach((x, layer) => {
      nodes.forEach((y, node) => {
        context.fillStyle = ["#c18f50", "#aebbb9", "#70838a"][layer];
        context.beginPath();
        context.arc(x, y, 16, 0, Math.PI * 2);
        context.fill();
      });
    });
    const pulseX = 172 + ((time * 138) % 376);
    context.fillStyle = "#f4d49a";
    context.beginPath();
    context.arc(pulseX, 570 + Math.sin(time) * 55, 8, 0, Math.PI * 2);
    context.fill();
  } else if (sceneKind === "materials") {
    context.fillStyle = "#455256";
    context.fillRect(112, 475, 496, 370);
    context.fillStyle = "#aab5b2";
    context.fillRect(142, 505, 436, 310);
    context.fillStyle = "#525d60";
    context.fillRect(168, 535, 174, 250);
    context.fillStyle = "#e0ded1";
    context.fillRect(352, 523, 16, 276);
    context.fillStyle = "#7f8e8b";
    context.fillRect(378, 535, 174, 250);
    for (let layer = 0; layer < 5; layer += 1) {
      context.fillStyle = "#bd8750";
      context.fillRect(182, 560 + layer * 44, 146, 5);
      context.fillRect(392, 560 + layer * 44, 146, 5);
    }
    for (let ion = 0; ion < 5; ion += 1) {
      const progress = (time * 0.12 + ion / 5) % 1;
      context.fillStyle = "#e5bd75";
      context.beginPath();
      context.arc(190 + progress * 346, 562 + ion * 43, 7, 0, Math.PI * 2);
      context.fill();
    }
  } else {
    const crankAngle = time * 2.2;
    context.fillStyle = "#414d51";
    context.fillRect(104, 448, 512, 408);
    context.fillStyle = "#aeb7b5";
    context.fillRect(132, 476, 456, 352);
    for (let cylinder = 0; cylinder < 4; cylinder += 1) {
      const x = 186 + cylinder * 110;
      context.strokeStyle = "#465257";
      context.lineWidth = 16;
      context.strokeRect(x - 30, 525, 60, 213);
      const offset = Math.cos(crankAngle + (cylinder === 1 || cylinder === 2 ? Math.PI : 0)) * 30;
      context.fillStyle = "#c6ccc5";
      context.fillRect(x - 23, 622 + offset, 46, 42);
      drawLink(x, 664 + offset, x + Math.sin(crankAngle + cylinder * Math.PI) * 32, 780, 10, "#bd8d4e");
    }
    context.strokeStyle = "#59666a";
    context.lineWidth = 28;
    context.beginPath();
    context.moveTo(156, 790);
    context.lineTo(568, 790);
    context.stroke();
  }
}

function drawSoftwareConstruction(context: CanvasRenderingContext2D, time: number, progress: number) {
  const sky = context.createLinearGradient(0, 0, 0, 650);
  sky.addColorStop(0, "#9fb0b4");
  sky.addColorStop(0.56, "#c5c9c3");
  sky.addColorStop(1, "#e0d6c3");
  context.fillStyle = sky;
  context.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);

  const sun = context.createRadialGradient(525, 210, 8, 525, 210, 360);
  sun.addColorStop(0, "rgba(255,241,213,0.46)");
  sun.addColorStop(1, "rgba(255,241,213,0)");
  context.fillStyle = sun;
  context.fillRect(170, 0, 550, 580);

  const distantBuildings = [
    { x: 52, y: 422, w: 74, h: 148 },
    { x: 140, y: 368, w: 102, h: 202 },
    { x: 446, y: 330, w: 124, h: 240 },
    { x: 588, y: 396, w: 76, h: 174 },
  ];
  distantBuildings.forEach((building, index) => {
    const front = index === 2 ? "#8e9998" : "#98a3a0";
    drawDepthBlock(context, building.x, building.y, building.w, building.h, 28, "#bac0b7", front, "#6f7b7b");
    context.fillStyle = "rgba(205,219,218,0.48)";
    for (let row = 0; row < Math.floor(building.h / 27); row += 1) {
      for (let column = 0; column < Math.floor(building.w / 19); column += 1) {
        context.fillRect(building.x + 10 + column * 19, building.y + 14 + row * 27, 9, 13);
      }
    }
  });

  const cameraScale = 1 + Math.sin(progress * Math.PI) * 0.035;
  context.save();
  context.translate(FRAME_WIDTH * (1 - cameraScale) / 2 - Math.sin(progress * Math.PI) * 5, FRAME_HEIGHT * (1 - cameraScale) / 2);
  context.scale(cameraScale, cameraScale);

  const rigX = 244;
  const holeX = 368;
  const groundY = 596;
  const rigBase = context.createLinearGradient(140, 500, 320, 585);
  rigBase.addColorStop(0, "#707b7d");
  rigBase.addColorStop(0.5, "#3b484d");
  rigBase.addColorStop(1, "#252f33");
  drawDepthBlock(context, rigX - 79, 532, 144, 47, 28, "#7e8988", "#354247", "#252f32");
  context.fillStyle = rigBase;
  context.beginPath();
  context.roundRect(rigX - 81, 532, 152, 34, 14);
  context.fill();
  for (let wheel = 0; wheel < 5; wheel += 1) {
    context.fillStyle = wheel % 2 === 0 ? "#a5aaa5" : "#515b5d";
    context.beginPath();
    context.arc(rigX - 60 + wheel * 25, 553, 9, 0, Math.PI * 2);
    context.fill();
  }
  drawDepthBlock(context, rigX - 49, 468, 91, 62, 24, "#d7ad63", "#a77d3d", "#705733");
  context.fillStyle = "#b6c3c2";
  context.fillRect(rigX - 10, 472, 29, 34);
  context.fillStyle = "rgba(195,221,224,0.9)";
  context.fillRect(rigX - 6, 477, 19, 21);

  const mastTop = 199;
  context.strokeStyle = "#39464a";
  context.lineWidth = 13;
  context.beginPath();
  context.moveTo(rigX, groundY - 22);
  context.lineTo(rigX, mastTop);
  context.stroke();
  context.strokeStyle = "#aeb9b6";
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(rigX - 24, groundY - 23);
  context.lineTo(rigX - 24, mastTop + 12);
  context.moveTo(rigX + 24, groundY - 23);
  context.lineTo(rigX + 24, mastTop + 12);
  context.stroke();
  context.lineWidth = 4;
  for (let braceY = mastTop + 22; braceY < groundY - 37; braceY += 45) {
    context.beginPath();
    context.moveTo(rigX - 24, braceY);
    context.lineTo(rigX + 24, braceY + 45);
    context.moveTo(rigX + 24, braceY);
    context.lineTo(rigX - 24, braceY + 45);
    context.stroke();
  }
  context.strokeStyle = "#526066";
  context.lineWidth = 11;
  context.beginPath();
  context.moveTo(rigX + 3, mastTop + 12);
  context.lineTo(holeX, 281);
  context.lineTo(holeX, 355);
  context.stroke();
  context.fillStyle = "#d2a45b";
  context.beginPath();
  context.roundRect(holeX - 27, 340, 54, 45, 8);
  context.fill();

  fillPolygon(context, [[34, groundY], [325, groundY], [325, 1090], [34, 1090]], "#92704f");
  fillPolygon(context, [[408, groundY], [692, groundY], [692, 1090], [408, 1090]], "#92704f");
  const layerColors = [
    ["#d4b68a", "#9b7956", "#745a42"],
    ["#c4a47d", "#856d53", "#67523f"],
    ["#aaa08c", "#777266", "#5c5952"],
    ["#91908a", "#656662", "#4b4d4c"],
  ];
  layerColors.forEach(([topColor, frontColor, sideColor], index) => {
    const y = groundY + index * 122;
    const leftX = 34 + index * 5;
    const leftWidth = 291 - index * 5;
    const rightX = 408;
    const rightWidth = 284 - index * 5;
    drawDepthBlock(context, leftX, y, leftWidth, 122, 31, topColor, frontColor, sideColor);
    drawDepthBlock(context, rightX, y, rightWidth, 122, 31, topColor, frontColor, sideColor);
    context.strokeStyle = "rgba(240,221,187,0.22)";
    context.lineWidth = 1;
    for (let line = 0; line < 4; line += 1) {
      const lineY = y + 20 + line * 25;
      context.beginPath();
      context.moveTo(leftX + 8, lineY);
      context.lineTo(leftX + leftWidth - 3, lineY + (line % 2 ? 1 : -1));
      context.moveTo(rightX + 2, lineY + 4);
      context.lineTo(rightX + rightWidth - 8, lineY);
      context.stroke();
    }
    for (let grain = 0; grain < 18; grain += 1) {
      const grainY = y + 10 + ((grain * 29 + index * 13) % 100);
      context.fillStyle = grain % 2 ? "rgba(35,32,27,0.12)" : "rgba(248,231,201,0.12)";
      context.fillRect(leftX + 12 + ((grain * 43) % Math.max(1, leftWidth - 24)), grainY, 3 + (grain % 4), 2);
      context.fillRect(rightX + 10 + ((grain * 31) % Math.max(1, rightWidth - 20)), grainY + 3, 4 + (grain % 3), 2);
    }
  });
  context.fillStyle = "#8b7458";
  context.fillRect(34, groundY - 8, 291, 10);
  context.fillRect(408, groundY - 8, 284, 10);

  const hammering = progress < 0.26;
  const drilling = progress >= 0.25 && progress < 0.57;
  const grouting = progress >= 0.49 && progress < 0.78;
  const planting = progress >= 0.66;
  if (hammering) {
    const bounce = Math.max(0, Math.sin(time * 11)) * 24;
    const hammerGradient = context.createLinearGradient(holeX - 25, 0, holeX + 28, 0);
    hammerGradient.addColorStop(0, "#735837");
    hammerGradient.addColorStop(0.5, "#e0b96c");
    hammerGradient.addColorStop(1, "#86683d");
    context.fillStyle = hammerGradient;
    context.fillRect(holeX - 21, 470 - bounce, 42, 78);
    context.fillStyle = "#404b4e";
    context.fillRect(holeX - 28, 532 - bounce, 56, 22);
    for (let ripple = 0; ripple < 3; ripple += 1) {
      context.strokeStyle = `rgba(242,220,177,${0.42 - ripple * 0.1})`;
      context.lineWidth = 2;
      context.beginPath();
      context.ellipse(holeX, groundY - 2, 28 + ripple * 19 + (time * 16) % 22, 7 + ripple * 5, 0, 0, Math.PI * 2);
      context.stroke();
    }
  }

  if (drilling) {
    const rotation = time * 5;
    const drillGradient = context.createLinearGradient(holeX - 18, 0, holeX + 20, 0);
    drillGradient.addColorStop(0, "#313d42");
    drillGradient.addColorStop(0.44, "#b8c0bc");
    drillGradient.addColorStop(0.62, "#e0e0d7");
    drillGradient.addColorStop(1, "#47545a");
    context.fillStyle = drillGradient;
    context.fillRect(holeX - 10, 356, 20, 604);
    context.strokeStyle = "#59676b";
    context.lineWidth = 7;
    context.beginPath();
    for (let y = 390; y <= 946; y += 16) {
      const x = holeX + Math.sin(y * 0.047 + rotation) * 24;
      if (y === 390) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
    context.strokeStyle = "rgba(232,235,225,0.78)";
    context.lineWidth = 2;
    context.beginPath();
    for (let y = 390; y <= 946; y += 16) {
      const x = holeX + Math.sin(y * 0.047 + rotation) * 24;
      if (y === 390) context.moveTo(x + 4, y);
      else context.lineTo(x + 4, y);
    }
    context.stroke();
  }

  if (grouting || planting) {
    const groutHeight = grouting ? 270 + Math.max(0, Math.min(1, (progress - 0.49) / 0.19)) * 170 : 440;
    const groutGradient = context.createLinearGradient(holeX - 36, 0, holeX + 38, 0);
    groutGradient.addColorStop(0, "rgba(125,130,124,0.42)");
    groutGradient.addColorStop(0.42, "rgba(210,209,197,0.86)");
    groutGradient.addColorStop(0.7, "rgba(162,163,153,0.78)");
    groutGradient.addColorStop(1, "rgba(104,109,105,0.48)");
    context.fillStyle = groutGradient;
    context.fillRect(holeX - 34, groundY - groutHeight, 68, groutHeight);
    context.fillStyle = "rgba(234,232,216,0.8)";
    context.beginPath();
    context.ellipse(holeX, groundY, 34, 12, 0, 0, Math.PI * 2);
    context.fill();
  }

  if (planting) {
    const insertion = Math.max(0, Math.min(1, (progress - 0.66) / 0.23));
    const pileTop = groundY - 150 * (1 - insertion);
    const pileHeight = 420;
    const pileGradient = context.createLinearGradient(holeX - 30, 0, holeX + 33, 0);
    pileGradient.addColorStop(0, "#747773");
    pileGradient.addColorStop(0.2, "#d8d6cc");
    pileGradient.addColorStop(0.53, "#eeeae0");
    pileGradient.addColorStop(0.82, "#bbbcb6");
    pileGradient.addColorStop(1, "#696f6d");
    context.fillStyle = pileGradient;
    context.fillRect(holeX - 24, pileTop, 48, pileHeight);
    context.fillStyle = "#e2e0d7";
    context.beginPath();
    context.ellipse(holeX, pileTop, 24, 8, 0, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "rgba(75,80,77,0.42)";
    context.lineWidth = 2;
    for (let seam = 0; seam < 7; seam += 1) {
      const seamY = pileTop + 54 + seam * 51;
      context.beginPath();
      context.moveTo(holeX - 20, seamY);
      context.lineTo(holeX + 19, seamY - 2);
      context.stroke();
    }
  }

  context.restore();
}

function drawSoftwareMechanism(
  context: CanvasRenderingContext2D,
  time: number,
  progress: number,
  sceneKind: EngineeringSceneKind,
) {
  if (sceneKind !== "mechanism") {
    drawSoftwareTopic(context, time, sceneKind);
    return;
  }

  const background = context.createLinearGradient(0, 0, 0, FRAME_HEIGHT);
  background.addColorStop(0, "#aab9bd");
  background.addColorStop(0.55, "#c9c7bd");
  background.addColorStop(1, "#706b61");
  context.fillStyle = background;
  context.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);

  const zoom = 1 + Math.sin(progress * Math.PI) * 0.035;
  context.save();
  context.translate(FRAME_WIDTH * (1 - zoom) / 2, FRAME_HEIGHT * (1 - zoom) / 2);
  context.scale(zoom, zoom);
  drawDepthBlock(context, 74, 330, 570, 552, 62, "#9aa19a", "#495257", "#353d41");
  drawDepthBlock(context, 115, 385, 492, 438, 34, "#c2c5bd", "#8f9895", "#626c70");
  const metalGradient = context.createLinearGradient(150, 390, 552, 780);
  metalGradient.addColorStop(0, "#35444a");
  metalGradient.addColorStop(0.43, "#899596");
  metalGradient.addColorStop(1, "#364248");
  drawDepthBlock(context, 148, 420, 426, 360, 26, "#a5aeaa", "#576267", "#394348");
  context.fillStyle = metalGradient;
  context.fillRect(181, 455, 356, 287);
  context.strokeStyle = "rgba(229,222,204,0.45)";
  context.lineWidth = 4;
  context.strokeRect(181, 455, 356, 287);

  const drivingGearAngle = time * 0.7;
  const drivenGearAngle = Math.PI - 3 * Math.PI / (4 * 12) - drivingGearAngle * 16 / 12;
  const gearOne = { x: 255, y: 566, radius: 95 };
  const gearTwo = { x: 425, y: 566, radius: 75 };
  drawSteelGear(context, gearOne.x, gearOne.y, gearOne.radius, 16, drivingGearAngle);
  drawSteelGear(context, gearTwo.x, gearTwo.y, gearTwo.radius, 12, drivenGearAngle);

  const crankRadius = 24;
  const crankX = gearTwo.x + Math.cos(drivenGearAngle) * crankRadius;
  const crankY = gearTwo.y + Math.sin(drivenGearAngle) * crankRadius;
  const sliderX = 540;
  const connectingRodLength = 130;
  const rodX = sliderX - crankX;
  const rodY = Math.sqrt(Math.max(0, connectingRodLength ** 2 - rodX ** 2));
  const pistonY = crankY + rodY;

  context.strokeStyle = "#566267";
  context.lineWidth = 9;
  context.beginPath();
  context.moveTo(crankX, crankY);
  context.lineTo(sliderX, pistonY);
  context.stroke();
  context.fillStyle = "#d0a45d";
  context.beginPath();
  context.arc(crankX, crankY, 8, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#414c51";
  context.fillRect(sliderX - 18, 455, 36, 200);
  const piston = context.createLinearGradient(sliderX - 22, 0, sliderX + 22, 0);
  piston.addColorStop(0, "#424f54");
  piston.addColorStop(0.42, "#ded5bf");
  piston.addColorStop(1, "#687378");
  context.fillStyle = piston;
  context.fillRect(sliderX - 17, pistonY - 30, 34, 60);
  context.fillStyle = "#c2a36c";
  context.fillRect(sliderX - 7, pistonY - 91, 14, 65);
  context.fillStyle = "#c2a36c";
  context.beginPath();
  context.arc(sliderX, pistonY, 8, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "rgba(246,225,183,0.6)";
  context.fillRect(sliderX - 13, pistonY - 25, 4, 50);
  context.restore();
}

export class CinematicEngineeringScene {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, FRAME_WIDTH / FRAME_HEIGHT, 0.1, 100);
  private readonly renderer: THREE.WebGLRenderer | null;
  private readonly random: () => number;
  private readonly sceneKind: EngineeringSceneKind;
  private readonly animated: Array<(time: number, progress: number) => void> = [];
  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly ownedTextures = new Set<THREE.Texture>();

  constructor(
    private readonly title: string,
    private readonly script: string,
    outputWidth: number,
    outputHeight: number,
    subcategory: string,
  ) {
    this.sceneKind = classifyScene(`${title} ${script}`, subcategory);
    this.random = seededRandom(`${title}:${script}`);
    const probeCanvas = document.createElement("canvas");
    const webglAvailable = Boolean(probeCanvas.getContext("webgl2"));
    probeCanvas.remove();

    let renderer: THREE.WebGLRenderer | null = null;
    if (webglAvailable) {
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: false,
          powerPreference: "high-performance",
          preserveDrawingBuffer: true,
        });
        renderer.setSize(outputWidth, outputHeight, false);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
      } catch {
        renderer = null;
      }
    }
    this.renderer = renderer;

    this.scene.background = new THREE.Color("#aabac1");
    this.scene.fog = new THREE.Fog("#aabac1", 22, 48);
    this.camera.position.set(14, 10.5, 25);
    this.camera.lookAt(0, 0.3, 0);

    if (this.renderer) {
      this.addLighting();
      switch (this.sceneKind) {
        case "foundation":
          this.buildFoundationScene();
          break;
        case "robotics":
          this.buildRoboticsScene();
          break;
        case "semiconductor":
          this.buildSemiconductorScene();
          break;
        case "aircraft":
        case "shockwave":
        case "propeller":
          this.buildAircraftScene();
          break;
        case "turbine":
          this.buildTurbineScene();
          break;
        case "engine":
          this.buildEngineScene();
          break;
        case "computing":
          this.buildComputingScene();
          break;
        case "materials":
          this.buildMaterialsScene();
          break;
        case "mechanism":
          this.buildMechanicalScene();
          break;
      }
    }
  }

  private material(color: string, roughness: number, texture?: THREE.Texture, metalness = 0) {
    if (texture) this.ownedTextures.add(texture);
    const material = createMaterial(color, roughness, texture, metalness);
    this.ownedMaterials.add(material);
    return material;
  }

  private addLighting() {
    const hemisphere = new THREE.HemisphereLight("#eff7fa", "#5c4a39", 2.1);
    this.scene.add(hemisphere);

    const sun = new THREE.DirectionalLight("#fff1d5", 3.4);
    sun.position.set(-10, 18, 13);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.00025;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight("#b9d5e3", 1.15);
    fill.position.set(10, 6, -12);
    this.scene.add(fill);
  }

  private buildFoundationScene() {
    const soilTexture = createSurfaceTexture("#92704f", this.title, "soil");
    const clayTexture = createSurfaceTexture("#766451", this.title, "soil");
    const rockTexture = createSurfaceTexture("#62605c", this.title, "concrete");
    const concreteTexture = createSurfaceTexture("#c4c4bb", this.title, "concrete");
    const steelTexture = createSurfaceTexture("#52616a", this.title, "steel");
    const soil = this.material("#d6b287", 0.98, soilTexture);
    const clay = this.material("#a88b67", 0.98, clayTexture);
    const rock = this.material("#85827c", 0.94, rockTexture);
    const concrete = this.material("#e0ded5", 0.86, concreteTexture);
    const steel = this.material("#8b979c", 0.43, steelTexture, 0.48);
    const darkSteel = this.material("#435158", 0.5, steelTexture, 0.52);
    const glass = this.material("#91aab4", 0.24, undefined, 0.18);
    const warmMetal = this.material("#d29a46", 0.42, steelTexture, 0.38);
    const holeX = -1.55;
    const gap = 0.94;
    const soilWidth = 16;
    const leftEdge = -soilWidth / 2;
    const rightEdge = soilWidth / 2;
    const leftWidth = holeX - gap - leftEdge;
    const rightWidth = rightEdge - holeX - gap;
    const leftCenter = leftEdge + leftWidth / 2;
    const rightCenter = holeX + gap + rightWidth / 2;
    const depth = 10;

    const addSplitLayer = (top: number, thickness: number, material: THREE.Material) => {
      const y = top - thickness / 2;
      addBox(this.scene, new THREE.Vector3(leftWidth, thickness, depth), new THREE.Vector3(leftCenter, y, 0), material);
      addBox(this.scene, new THREE.Vector3(rightWidth, thickness, depth), new THREE.Vector3(rightCenter, y, 0), material);
    };

    addSplitLayer(0, 1.8, soil);
    addSplitLayer(-1.8, 2.2, clay);
    addSplitLayer(-4, 2.2, rock);
    addSplitLayer(-6.2, 2.4, this.material("#696b69", 0.96, createSurfaceTexture("#696b69", this.title, "soil")));
    addSplitLayer(0.12, 0.16, this.material("#6b5a48", 0.98, soilTexture));

    this.addCityBackground(glass, concrete, darkSteel);
    this.addConstructionRig(steel, darkSteel, warmMetal, holeX);
    this.addEarthDetails(soil, rock);

    const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.44, 7.45, 32, 1), concrete);
    pile.position.set(holeX, -3.45, 0.05);
    pile.castShadow = true;
    pile.receiveShadow = true;
    this.scene.add(pile);
    pile.visible = false;

    const pileCap = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.22, 32), concrete);
    pileCap.position.set(holeX, 0.1, 0.05);
    pileCap.castShadow = true;
    this.scene.add(pileCap);
    pileCap.visible = false;

    const augerGroup = new THREE.Group();
    augerGroup.position.set(holeX, 0.75, 0.05);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 8.7, 18), darkSteel);
    shaft.position.y = -2.8;
    shaft.castShadow = true;
    augerGroup.add(shaft);
    const flightPoints: THREE.Vector3[] = [];
    for (let step = 0; step <= 280; step += 1) {
      const ratio = step / 280;
      const angle = ratio * Math.PI * 2 * 8;
      flightPoints.push(new THREE.Vector3(Math.cos(angle) * 0.42, -0.3 - ratio * 7.5, Math.sin(angle) * 0.42));
    }
    const flight = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(flightPoints), 320, 0.075, 8, false),
      steel,
    );
    flight.castShadow = true;
    augerGroup.add(flight);
    this.scene.add(augerGroup);
    augerGroup.visible = false;

    const groutGroup = new THREE.Group();
    const grout = new THREE.MeshStandardMaterial({
      color: "#aaa89e",
      roughness: 0.88,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.ownedMaterials.add(grout);
    const groutSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.63, 0.67, 6.4, 32), grout);
    groutSleeve.position.set(holeX, -3.1, 0.06);
    groutSleeve.castShadow = true;
    groutGroup.add(groutSleeve);
    const groutRim = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.08, 10, 40), grout);
    groutRim.rotation.x = Math.PI / 2;
    groutRim.position.set(holeX, 0.08, 0.06);
    groutGroup.add(groutRim);
    this.scene.add(groutGroup);
    groutGroup.visible = false;

    const hammer = new THREE.Group();
    const hammerHead = addBox(hammer, new THREE.Vector3(0.9, 1.4, 0.9), new THREE.Vector3(holeX, 1.2, 0.05), warmMetal);
    addBox(hammer, new THREE.Vector3(0.5, 0.36, 0.5), new THREE.Vector3(holeX, 0.26, 0.05), darkSteel);
    this.scene.add(hammer);
    hammer.visible = false;

    const vibrationMaterial = new THREE.MeshBasicMaterial({ color: "#f4d4a1", transparent: true, opacity: 0.44, side: THREE.DoubleSide });
    this.ownedMaterials.add(vibrationMaterial);
    const vibrationRings = [0, 1, 2].map((index) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8 + index * 0.48, 0.018, 6, 64), vibrationMaterial);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(holeX, 0.09 + index * 0.025, 0.05);
      this.scene.add(ring);
      ring.visible = false;
      return ring;
    });

    this.animated.push((time, progress) => {
      const drilling = progress >= 0.25 && progress < 0.57;
      const grouting = progress >= 0.49 && progress < 0.76;
      const planting = progress >= 0.66 && progress < 0.9;
      const hammering = progress < 0.26;

      hammer.visible = hammering;
      hammerHead.position.y = 1.18 + (hammering ? Math.max(0, Math.sin(time * 11)) * 0.34 : 0);
      vibrationRings.forEach((ring, index) => {
        ring.visible = hammering;
        const ripple = 1 + ((time * 0.58 + index * 0.28) % 1) * 0.42;
        ring.scale.setScalar(ripple);
        vibrationMaterial.opacity = hammering ? 0.36 - ((time * 0.58 + index * 0.28) % 1) * 0.24 : 0;
      });

      augerGroup.visible = drilling;
      augerGroup.rotation.y = time * 2.4;
      augerGroup.position.y = 0.9 - Math.max(0, Math.min(1, (progress - 0.25) / 0.32)) * 0.55;

      groutGroup.visible = grouting || planting;
      groutSleeve.scale.y = grouting ? 0.48 + Math.max(0, Math.min(1, (progress - 0.49) / 0.19)) * 0.52 : 1;
      groutSleeve.position.y = -6.2 + groutSleeve.scale.y * 3.1;

      pile.visible = planting || progress >= 0.9;
      pileCap.visible = pile.visible;
      const insertion = planting ? Math.max(0, Math.min(1, (progress - 0.66) / 0.23)) : 1;
      pile.position.y = 1.45 - insertion * 4.9;
      pileCap.position.y = pile.position.y + 3.82;
      this.camera.position.x = 14 + Math.sin(progress * Math.PI) * 0.55;
      this.camera.position.y = 10.5 - Math.sin(progress * Math.PI * 0.8) * 0.65;
      this.camera.position.z = 25 - progress * 1.3;
      this.camera.lookAt(0, -0.25, 0);
    });
  }

  private addCityBackground(glass: THREE.Material, concrete: THREE.Material, darkSteel: THREE.Material) {
    const random = this.random;
    const buildings = [
      { x: -6.2, z: -5.8, width: 2.5, height: 5.2 },
      { x: -3.1, z: -7.5, width: 2.1, height: 6.8 },
      { x: 4.7, z: -5.7, width: 3, height: 8.5 },
      { x: 7.2, z: -7.2, width: 2.2, height: 5.4 },
    ];
    for (let buildingIndex = 0; buildingIndex < buildings.length; buildingIndex += 1) {
      const building = buildings[buildingIndex];
      addBox(
        this.scene,
        new THREE.Vector3(building.width, building.height, 1.8),
        new THREE.Vector3(building.x, building.height / 2 + 0.08, building.z),
        buildingIndex === 2 ? concrete : darkSteel,
      );
      const columns = Math.max(2, Math.floor(building.width / 0.42));
      const floors = Math.floor(building.height / 0.58);
      for (let floor = 0; floor < floors; floor += 1) {
        for (let column = 0; column < columns; column += 1) {
          const windowPane = new THREE.Mesh(
            new THREE.BoxGeometry(0.2, 0.25, 0.035),
            random() > 0.28 ? glass : concrete,
          );
          windowPane.position.set(
            building.x - building.width / 2 + 0.32 + column * 0.42,
            0.5 + floor * 0.56,
            building.z + 0.92,
          );
          this.scene.add(windowPane);
        }
      }
    }
  }

  private addConstructionRig(steel: THREE.Material, darkSteel: THREE.Material, warmMetal: THREE.Material, holeX: number) {
    const rig = new THREE.Group();
    const rigX = holeX - 2.4;
    addBox(rig, new THREE.Vector3(2.9, 0.54, 1.25), new THREE.Vector3(rigX, 0.58, -0.75), darkSteel);
    addBox(rig, new THREE.Vector3(1.75, 1.1, 1.18), new THREE.Vector3(rigX - 0.12, 1.3, -0.72), warmMetal);
    addBox(rig, new THREE.Vector3(0.82, 0.68, 1.2), new THREE.Vector3(rigX + 0.55, 1.52, -0.68), steel);

    for (const side of [-1, 1]) {
      const track = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.22, 20), darkSteel);
      track.rotation.x = Math.PI / 2;
      track.position.set(rigX + side * 0.98, 0.52, -1.42);
      rig.add(track);
      const farTrack = track.clone();
      farTrack.position.z = -0.05;
      rig.add(farTrack);
      addBox(rig, new THREE.Vector3(0.44, 0.32, 1.7), new THREE.Vector3(rigX + side * 0.98, 0.54, -0.74), darkSteel);
    }

    const mastX = rigX + 0.34;
    const mastBottom = new THREE.Vector3(mastX, 1.75, -0.72);
    const mastTop = new THREE.Vector3(mastX, 9.3, -0.72);
    addBeam(rig, mastBottom, mastTop, 0.12, steel, 10);
    addBeam(rig, new THREE.Vector3(mastX - 0.44, 1.85, -0.72), new THREE.Vector3(mastX - 0.44, 9.1, -0.72), 0.075, darkSteel, 8);
    addBeam(rig, new THREE.Vector3(mastX + 0.44, 1.85, -0.72), new THREE.Vector3(mastX + 0.44, 9.1, -0.72), 0.075, darkSteel, 8);
    for (let height = 2.2; height < 8.8; height += 1.05) {
      addBeam(rig, new THREE.Vector3(mastX - 0.44, height, -0.72), new THREE.Vector3(mastX + 0.44, height + 1.05, -0.72), 0.035, steel, 6);
      addBeam(rig, new THREE.Vector3(mastX + 0.44, height, -0.72), new THREE.Vector3(mastX - 0.44, height + 1.05, -0.72), 0.035, steel, 6);
    }
    addBeam(rig, new THREE.Vector3(mastX, 8.55, -0.72), new THREE.Vector3(holeX, 7.6, 0.05), 0.11, darkSteel);
    addBeam(rig, new THREE.Vector3(mastX, 7.65, -0.72), new THREE.Vector3(holeX, 7.65, 0.05), 0.09, steel);
    addBox(rig, new THREE.Vector3(1.2, 0.55, 1.05), new THREE.Vector3(holeX, 7.18, 0.05), warmMetal);
    this.scene.add(rig);
  }

  private addEarthDetails(soil: THREE.Material, rock: THREE.Material) {
    const random = this.random;
    const rubbleMaterials = [soil, rock];
    for (let index = 0; index < 32; index += 1) {
      const x = -7 + random() * 14;
      const z = 4.9 + random() * 1.2;
      if (Math.abs(x + 1.55) < 1.2) continue;
      const size = 0.1 + random() * 0.24;
      const stone = new THREE.Mesh(
        new THREE.DodecahedronGeometry(size, 0),
        rubbleMaterials[Math.floor(random() * rubbleMaterials.length)],
      );
      stone.position.set(x, size * 0.38, z);
      stone.rotation.set(random(), random(), random());
      stone.castShadow = true;
      this.scene.add(stone);
    }
  }

  private buildRoboticsScene() {
    this.scene.background = new THREE.Color("#b8c2c2");
    this.scene.fog = new THREE.Fog("#b8c2c2", 24, 58);
    const steelTexture = createSurfaceTexture("#667278", this.title, "steel");
    const steel = this.material("#aab5b7", 0.42, steelTexture, 0.62);
    const darkSteel = this.material("#3f4a4e", 0.56, steelTexture, 0.48);
    const safetyYellow = this.material("#d2a04b", 0.4, undefined, 0.42);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 28),
      this.material("#777c78", 0.94, createSurfaceTexture("#777c78", this.title, "concrete")),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.15;
    floor.receiveShadow = true;
    this.scene.add(floor);

    addBox(this.scene, new THREE.Vector3(7.5, 0.38, 4.8), new THREE.Vector3(1.7, -3.88, 0), darkSteel);
    addBox(this.scene, new THREE.Vector3(0.95, 0.92, 0.95), new THREE.Vector3(-1.35, -3.18, 0), safetyYellow);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.96, 0.55, 40), darkSteel);
    base.position.set(-1.35, -2.44, 0);
    base.castShadow = true;
    this.scene.add(base);

    const shoulder = new THREE.Group();
    shoulder.position.set(-1.35, -2.15, 0);
    this.scene.add(shoulder);
    const shoulderJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.57, 0.58, 32), steel);
    shoulderJoint.rotation.x = Math.PI / 2;
    shoulder.add(shoulderJoint);
    addBox(shoulder, new THREE.Vector3(0.78, 2.7, 0.72), new THREE.Vector3(0, 1.35, 0), safetyYellow);
    addBox(shoulder, new THREE.Vector3(0.88, 0.2, 0.78), new THREE.Vector3(0, 0.38, 0.03), darkSteel);

    const elbow = new THREE.Group();
    elbow.position.y = 2.68;
    shoulder.add(elbow);
    const elbowJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.62, 28), steel);
    elbowJoint.rotation.x = Math.PI / 2;
    elbow.add(elbowJoint);
    addBox(elbow, new THREE.Vector3(0.56, 2.2, 0.58), new THREE.Vector3(0, 1.1, 0), safetyYellow);

    const wrist = new THREE.Group();
    wrist.position.y = 2.08;
    elbow.add(wrist);
    const wristJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.62, 24), darkSteel);
    wristJoint.rotation.x = Math.PI / 2;
    wrist.add(wristJoint);
    addBox(wrist, new THREE.Vector3(0.22, 0.58, 0.2), new THREE.Vector3(0, 0.48, 0), steel);
    const gripper = new THREE.Group();
    gripper.position.y = 0.78;
    wrist.add(gripper);
    addBox(gripper, new THREE.Vector3(0.58, 0.16, 0.36), new THREE.Vector3(0, 0, 0), darkSteel);
    const leftFinger = addBox(
      gripper,
      new THREE.Vector3(0.13, 0.62, 0.2),
      new THREE.Vector3(-0.2, 0.34, 0),
      steel,
    );
    const rightFinger = addBox(
      gripper,
      new THREE.Vector3(0.13, 0.62, 0.2),
      new THREE.Vector3(0.2, 0.34, 0),
      steel,
    );

    addBox(this.scene, new THREE.Vector3(1.08, 0.78, 1.08), new THREE.Vector3(3.35, -3.3, 0.15), steel);
    addBox(this.scene, new THREE.Vector3(1.3, 0.14, 1.3), new THREE.Vector3(3.35, -2.84, 0.15), safetyYellow);

    this.camera.position.set(10.5, 7.5, 23);
    this.camera.lookAt(0.15, -0.1, 0);
    const phaseOffset = this.random() * Math.PI * 2;
    this.animated.push((time, progress) => {
      const phase = time * 0.62 + phaseOffset;
      shoulder.rotation.z = -0.42 + Math.sin(phase) * 0.28;
      elbow.rotation.z = 1.02 + Math.sin(phase * 0.76 + 0.8) * 0.34;
      wrist.rotation.z = -0.45 - Math.sin(phase * 0.76 + 0.8) * 0.2;
      leftFinger.rotation.z = Math.sin(time * 1.8 + phaseOffset) * 0.08;
      rightFinger.rotation.z = -leftFinger.rotation.z;
      this.camera.position.x = 10.5 + Math.sin(progress * Math.PI) * 1.1;
      this.camera.position.z = 23 - progress * 0.8;
      this.camera.lookAt(0.15, -0.1, 0);
    });
  }

  private buildSemiconductorScene() {
    this.scene.background = new THREE.Color("#aebdc1");
    this.scene.fog = new THREE.Fog("#aebdc1", 23, 55);
    const boardMaterial = this.material("#36534d", 0.68, undefined, 0.24);
    const silicon = this.material("#526b7b", 0.35, undefined, 0.56);
    const copper = this.material("#c18a50", 0.32, undefined, 0.72);
    const metal = this.material("#d1d2c7", 0.28, undefined, 0.68);
    const darkMetal = this.material("#3d4c53", 0.5, undefined, 0.52);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      this.material("#68716f", 0.94, createSurfaceTexture("#68716f", this.title, "concrete")),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.65;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const wafer = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.25, 0.2, 72), silicon);
    wafer.position.set(-3.15, -1.66, 0);
    wafer.castShadow = true;
    wafer.receiveShadow = true;
    this.scene.add(wafer);
    const waferRim = new THREE.Mesh(new THREE.TorusGeometry(2.18, 0.045, 10, 96), metal);
    waferRim.rotation.x = Math.PI / 2;
    waferRim.position.set(-3.15, -1.54, 0);
    this.scene.add(waferRim);
    for (let row = -2; row <= 2; row += 1) {
      for (let column = -2; column <= 2; column += 1) {
        const x = column * 0.52;
        const z = row * 0.52;
        if (x * x + z * z > 3.72) continue;
        const die = addBox(
          this.scene,
          new THREE.Vector3(0.46, 0.045, 0.46),
          new THREE.Vector3(-3.15 + x, -1.535, z),
          column % 2 === row % 2 ? metal : darkMetal,
        );
        die.rotation.y = (this.random() - 0.5) * 0.04;
      }
    }

    const boardX = 3.12;
    addBox(
      this.scene,
      new THREE.Vector3(5.9, 0.28, 5.3),
      new THREE.Vector3(boardX, -2.12, 0),
      boardMaterial,
    );
    addBox(
      this.scene,
      new THREE.Vector3(1.62, 0.44, 1.62),
      new THREE.Vector3(boardX, -1.76, 0),
      darkMetal,
    );
    addBox(
      this.scene,
      new THREE.Vector3(1.18, 0.14, 1.18),
      new THREE.Vector3(boardX, -1.47, 0),
      silicon,
    );
    for (const side of [-1, 1]) {
      for (let index = 0; index < 8; index += 1) {
        const offset = -0.63 + index * 0.18;
        addBox(
          this.scene,
          new THREE.Vector3(0.1, 0.1, 0.065),
          new THREE.Vector3(boardX + side * 0.86, -1.84, offset),
          copper,
        );
        addBox(
          this.scene,
          new THREE.Vector3(0.065, 0.1, 0.1),
          new THREE.Vector3(boardX + offset, -1.84, side * 0.86),
          copper,
        );
      }
    }

    const traces = [
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(boardX - 2.65, -1.95, -1.65),
        new THREE.Vector3(boardX - 1.6, -1.94, -1.65),
        new THREE.Vector3(boardX - 1.3, -1.9, -0.85),
        new THREE.Vector3(boardX - 0.72, -1.86, -0.45),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(boardX + 2.65, -1.95, 1.65),
        new THREE.Vector3(boardX + 1.65, -1.94, 1.65),
        new THREE.Vector3(boardX + 1.3, -1.9, 0.85),
        new THREE.Vector3(boardX + 0.72, -1.86, 0.45),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(boardX - 2.55, -1.95, 1.75),
        new THREE.Vector3(boardX - 1.7, -1.94, 1.75),
        new THREE.Vector3(boardX - 1.45, -1.9, 0.9),
        new THREE.Vector3(boardX - 0.7, -1.86, 0.55),
      ]),
    ];
    traces.forEach((trace) => {
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(trace, 36, 0.025, 6, false), copper));
    });
    const electrons = traces.map((trace, index) => {
      const electron = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), metal);
      this.scene.add(electron);
      return { electron, trace, offset: index / traces.length };
    });

    this.camera.position.set(10, 8.5, 24);
    this.camera.lookAt(0, -0.85, 0);
    const phaseOffset = this.random();
    this.animated.push((time, progress) => {
      electrons.forEach(({ electron, trace, offset }) => {
        const point = trace.getPointAt((time * 0.16 + offset + phaseOffset) % 1);
        electron.position.copy(point);
      });
      this.camera.position.x = 10 + Math.sin(progress * Math.PI) * 1.2;
      this.camera.position.z = 24 - progress * 1.2;
      this.camera.lookAt(0, -0.85, 0);
    });
  }

  private buildAircraftScene() {
    const sceneBackground = this.sceneKind === "shockwave" ? "#18232a" : "#a9c2ce";
    this.scene.background = new THREE.Color(sceneBackground);
    this.scene.fog = new THREE.Fog(sceneBackground, 28, 72);
    const aluminum = this.material("#c6d0d2", 0.3, undefined, 0.74);
    const painted = this.material("#e6e1d3", 0.38, undefined, 0.42);
    const engineMetal = this.material("#657178", 0.4, undefined, 0.66);
    const glass = this.material("#536e7a", 0.16, undefined, 0.28);
    const cloudMaterial = new THREE.MeshStandardMaterial({
      color: "#eef1ec",
      roughness: 1,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.ownedMaterials.add(cloudMaterial);

    const plane = new THREE.Group();
    this.scene.add(plane);
    const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 6.4, 8, 24), painted);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.castShadow = true;
    plane.add(fuselage);
    const wingShape = new THREE.Shape();
    wingShape.moveTo(-4.05, 0.62);
    wingShape.lineTo(-0.9, 1.35);
    wingShape.lineTo(-0.9, -1.05);
    wingShape.lineTo(-4.05, -0.05);
    wingShape.lineTo(4.05, -0.05);
    wingShape.lineTo(0.9, -1.05);
    wingShape.lineTo(0.9, 1.35);
    wingShape.lineTo(4.05, 0.62);
    wingShape.closePath();
    const wing = new THREE.Mesh(
      new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.12,
        bevelEnabled: true,
        bevelSegments: 1,
        bevelSize: 0.035,
        bevelThickness: 0.035,
      }),
      aluminum,
    );
    wing.rotation.x = -Math.PI / 2;
    wing.position.y = -0.08;
    wing.castShadow = true;
    wing.receiveShadow = true;
    plane.add(wing);
    addBox(plane, new THREE.Vector3(3.1, 0.12, 0.9), new THREE.Vector3(0, 0.05, -3.05), aluminum);
    addBox(plane, new THREE.Vector3(0.14, 1.02, 0.9), new THREE.Vector3(0, 0.48, -3.05), painted);
    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16), glass);
    cockpit.scale.set(0.82, 0.58, 1.5);
    cockpit.position.set(0, 0.26, 1.22);
    cockpit.castShadow = true;
    plane.add(cockpit);

    const rotors: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const enginePosition = new THREE.Vector3(side * 2.15, -0.25, 0.45);
      const engine = new THREE.Mesh(
        new THREE.CylinderGeometry(
          this.sceneKind === "propeller" ? 0.34 : 0.48,
          this.sceneKind === "propeller" ? 0.39 : 0.42,
          this.sceneKind === "propeller" ? 1.45 : 1.9,
          36,
        ),
        engineMetal,
      );
      engine.rotation.x = Math.PI / 2;
      engine.position.copy(enginePosition).add(new THREE.Vector3(0, 0, -0.85));
      engine.castShadow = true;
      plane.add(engine);

      const rotor = new THREE.Group();
      rotor.position.copy(enginePosition).add(new THREE.Vector3(0, 0, 0.12));
      if (this.sceneKind === "propeller") {
        const blurMaterial = new THREE.MeshBasicMaterial({
          color: "#b9c9cc",
          transparent: true,
          opacity: 0.2,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        this.ownedMaterials.add(blurMaterial);
        const blurDisc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 32), blurMaterial);
        blurDisc.position.z = -0.025;
        rotor.add(blurDisc);
        for (let bladeIndex = 0; bladeIndex < 3; bladeIndex += 1) {
          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.05, 0.07), aluminum);
          blade.position.y = 0.51;
          blade.rotation.z = bladeIndex * Math.PI * 2 / 3;
          blade.castShadow = true;
          rotor.add(blade);
        }
        const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.42, 20), painted);
        spinner.rotation.x = Math.PI / 2;
        spinner.position.z = 0.13;
        rotor.add(spinner);
      } else {
        const inletRing = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.055, 12, 40), aluminum);
        inletRing.position.z = 0.02;
        rotor.add(inletRing);
        for (let bladeIndex = 0; bladeIndex < 12; bladeIndex += 1) {
          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.045), aluminum);
          blade.position.y = 0.17;
          blade.rotation.z = bladeIndex * Math.PI * 2 / 12;
          blade.castShadow = true;
          rotor.add(blade);
        }
        const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.46, 24), painted);
        spinner.rotation.x = Math.PI / 2;
        spinner.position.z = 0.04;
        rotor.add(spinner);
      }
      plane.add(rotor);
      rotors.push(rotor);
    }

    if (this.sceneKind === "shockwave") {
      const shockMaterial = new THREE.MeshBasicMaterial({
        color: "#8edbe4",
        transparent: true,
        opacity: 0.23,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.ownedMaterials.add(shockMaterial);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(3.25, 8.2, 48, 1, true), shockMaterial);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(0, 0, -0.55);
      this.scene.add(cone);
      const waveRingMaterial = new THREE.MeshBasicMaterial({
        color: "#b3eaf0",
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      this.ownedMaterials.add(waveRingMaterial);
      for (const [radius, z] of [[1.05, 1.05], [2.05, -1.05], [2.75, -2.45]]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.035, 8, 64), waveRingMaterial);
        ring.position.z = z;
        this.scene.add(ring);
      }
      const coneLineMaterial = new THREE.LineBasicMaterial({
        color: "#80d9e3",
        transparent: true,
        opacity: 0.62,
      });
      this.ownedMaterials.add(coneLineMaterial);
      const coneTip = new THREE.Vector3(0, 0, 3.55);
      for (let ray = 0; ray < 12; ray += 1) {
        const angle = (ray / 12) * Math.PI * 2;
        const basePoint = new THREE.Vector3(
          Math.cos(angle) * 3.25,
          Math.sin(angle) * 3.25,
          -4.65,
        );
        const geometry = new THREE.BufferGeometry().setFromPoints([coneTip, basePoint]);
        this.scene.add(new THREE.Line(geometry, coneLineMaterial));
      }
      this.animated.push((time) => {
        shockMaterial.opacity = 0.12 + (Math.sin(time * 1.1) + 1) * 0.035;
      });
    }

    plane.position.set(0, 1.15, 0);
    if (this.sceneKind !== "shockwave") {
      for (let index = 0; index < 5; index += 1) {
        const cloud = new THREE.Group();
        const x = (this.random() - 0.5) * 24;
        const y = 2 + this.random() * 5;
        const z = -8 - this.random() * 15;
        for (let puff = 0; puff < 4; puff += 1) {
          const shape = new THREE.Mesh(
            new THREE.SphereGeometry(0.9 + this.random() * 0.7, 16, 12),
            cloudMaterial,
          );
          shape.position.set(puff * 0.95 - 1.4, this.random() * 0.55, this.random() * 0.4);
          cloud.add(shape);
        }
        cloud.position.set(x, y, z);
        this.scene.add(cloud);
      }
    }

    this.camera.position.set(8.5, 6.7, 23);
    this.camera.lookAt(0, 1.1, 0);
    const phaseOffset = (this.random() - 0.5) * 0.5;
    this.animated.push((time, progress) => {
      plane.rotation.z = Math.sin(time * 0.48 + phaseOffset) * 0.12;
      plane.rotation.y = Math.sin(time * 0.32 + phaseOffset) * 0.13;
      rotors.forEach((rotor, index) => {
        rotor.rotation.z = time * (index === 0 ? 2.4 : -2.4);
      });
      this.camera.position.x = 8.5 + Math.sin(progress * Math.PI) * 1.4;
      this.camera.position.z = 23 - progress * 1.2;
      this.camera.lookAt(0, 1.1, 0);
    });
  }

  private buildTurbineScene() {
    this.scene.background = new THREE.Color("#b7c4c2");
    this.scene.fog = new THREE.Fog("#b7c4c2", 26, 66);
    const steelTexture = createSurfaceTexture("#758187", this.title, "steel");
    const steel = this.material("#aeb8b7", 0.36, steelTexture, 0.7);
    const darkSteel = this.material("#49575b", 0.52, steelTexture, 0.58);
    const bladeMaterial = this.material("#e4e6df", 0.42, undefined, 0.2);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      this.material("#737e78", 0.98, createSurfaceTexture("#737e78", this.title, "soil")),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.55;
    floor.receiveShadow = true;
    this.scene.add(floor);

    addBox(this.scene, new THREE.Vector3(2.4, 0.5, 2.4), new THREE.Vector3(0, -4.28, 0), darkSteel);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.43, 6.6, 32), steel);
    tower.position.set(0, -0.75, 0);
    tower.castShadow = true;
    tower.receiveShadow = true;
    this.scene.add(tower);
    addBox(this.scene, new THREE.Vector3(1.7, 0.76, 1.25), new THREE.Vector3(0, 2.42, -0.34), darkSteel);
    const driveShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.82, 24), steel);
    driveShaft.rotation.x = Math.PI / 2;
    driveShaft.position.set(0, 2.42, 0.62);
    driveShaft.castShadow = true;
    this.scene.add(driveShaft);

    const rotor = new THREE.Group();
    rotor.position.set(0, 2.42, 1.12);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.44, 32), darkSteel);
    hub.rotation.x = Math.PI / 2;
    hub.castShadow = true;
    rotor.add(hub);
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.18, 0.18);
    bladeShape.lineTo(0.18, 0.18);
    bladeShape.lineTo(0.13, 1.85);
    bladeShape.lineTo(-0.09, 2.55);
    bladeShape.lineTo(-0.16, 2.5);
    bladeShape.closePath();
    const bladeGeometry = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.025,
      bevelThickness: 0.025,
    });
    for (let index = 0; index < 3; index += 1) {
      const blade = new THREE.Mesh(bladeGeometry, bladeMaterial);
      blade.rotation.z = index * Math.PI * 2 / 3;
      blade.castShadow = true;
      rotor.add(blade);
    }
    this.scene.add(rotor);

    this.camera.position.set(10.5, 8.2, 23);
    this.camera.lookAt(0, -0.15, 0);
    const phaseOffset = this.random() * Math.PI * 2;
    const rotationSpeed = 0.5 + this.random() * 0.45;
    this.animated.push((time, progress) => {
      rotor.rotation.z = time * rotationSpeed + phaseOffset;
      this.camera.position.x = 10.5 + Math.sin(progress * Math.PI) * 1.2;
      this.camera.position.z = 23 - progress * 1.1;
      this.camera.lookAt(0, -0.15, 0);
    });
  }

  private buildEngineScene() {
    this.scene.background = new THREE.Color("#aeb9bd");
    this.scene.fog = new THREE.Fog("#aeb9bd", 24, 56);
    const steelTexture = createSurfaceTexture("#637177", this.title, "steel");
    const steel = this.material("#b7c1c2", 0.38, steelTexture, 0.72);
    const darkSteel = this.material("#465359", 0.52, steelTexture, 0.58);
    const pistonMetal = this.material("#d1d3cc", 0.3, undefined, 0.74);
    const warmMetal = this.material("#c18f50", 0.34, undefined, 0.72);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 28),
      this.material("#727976", 0.94, createSurfaceTexture("#727976", this.title, "concrete")),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.45;
    floor.receiveShadow = true;
    this.scene.add(floor);

    addBox(this.scene, new THREE.Vector3(6.7, 4.55, 3.3), new THREE.Vector3(0, -0.28, 0), darkSteel);
    addBox(this.scene, new THREE.Vector3(6.15, 3.9, 0.22), new THREE.Vector3(0, -0.25, 1.75), steel);
    addBox(this.scene, new THREE.Vector3(5.65, 0.45, 2.7), new THREE.Vector3(0, 1.58, 0.12), darkSteel);
    const cylinderPositions = [-1.98, -0.66, 0.66, 1.98];
    const firingPhases = [0, Math.PI, Math.PI, 0];
    const pistons: THREE.Group[] = [];
    const connectingRods: THREE.Mesh[] = [];
    const crankRadius = 0.34;
    const connectingRodLength = 1.65;
    const cylinderPinZ = 2.12;
    const crankCenterY = -2.18;
    const crankCenterZ = 1.72;
    for (let index = 0; index < cylinderPositions.length; index += 1) {
      const x = cylinderPositions[index];
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.53, 0.53, 2.88, 32, 1, true),
        darkSteel,
      );
      sleeve.position.set(x, -0.05, 1.8);
      sleeve.castShadow = true;
      sleeve.receiveShadow = true;
      this.scene.add(sleeve);

      const piston = new THREE.Group();
      const pistonHead = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 0.42, 28), pistonMetal);
      pistonHead.castShadow = true;
      piston.add(pistonHead);
      const pistonPin = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), warmMetal);
      pistonPin.position.set(0, 0.27, 0);
      piston.add(pistonPin);
      this.scene.add(piston);
      pistons.push(piston);

      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.12, 1, 16),
        warmMetal,
      );
      rod.castShadow = true;
      this.scene.add(rod);
      connectingRods.push(rod);
    }
    const crankshaft = new THREE.Group();
    crankshaft.position.set(0, crankCenterY, crankCenterZ);
    const mainShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 5.5, 28), steel);
    mainShaft.rotation.z = Math.PI / 2;
    mainShaft.castShadow = true;
    crankshaft.add(mainShaft);
    cylinderPositions.forEach((x, index) => {
      const phase = firingPhases[index];
      const web = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.12), darkSteel);
      web.position.set(
        x,
        Math.cos(phase) * crankRadius / 2,
        Math.sin(phase) * crankRadius / 2,
      );
      web.rotation.x = phase;
      web.castShadow = true;
      crankshaft.add(web);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 20), warmMetal);
      pin.rotation.z = Math.PI / 2;
      pin.position.set(x, Math.cos(phase) * crankRadius, Math.sin(phase) * crankRadius);
      pin.castShadow = true;
      crankshaft.add(pin);
    });
    this.scene.add(crankshaft);

    const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 1.4, 20), steel);
    for (const x of cylinderPositions) {
      const tube = intake.clone();
      tube.position.set(x, 2.23, 1.18);
      tube.castShadow = true;
      this.scene.add(tube);
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 1.1, 18), warmMetal);
      exhaust.position.set(x, 1.98, 1.95);
      exhaust.rotation.z = 0.22;
      this.scene.add(exhaust);
    }

    this.camera.position.set(11.5, 8.2, 24);
    this.camera.lookAt(0, -0.15, 0.3);
    const phaseOffset = this.random() * Math.PI * 2;
    this.animated.push((time, progress) => {
      const crankAngle = time * 2.2 + phaseOffset;
      crankshaft.rotation.x = crankAngle;
      cylinderPositions.forEach((x, index) => {
        const angle = crankAngle + firingPhases[index];
        const pinY = crankCenterY + Math.cos(angle) * crankRadius;
        const pinZ = crankCenterZ + Math.sin(angle) * crankRadius;
        const verticalSeparation = Math.sqrt(
          connectingRodLength ** 2 - (cylinderPinZ - pinZ) ** 2,
        );
        const pistonPinY = pinY + verticalSeparation;
        pistons[index].position.set(x, pistonPinY - 0.27, cylinderPinZ);
        const pinPoint = new THREE.Vector3(x, pinY, pinZ);
        const pistonPoint = new THREE.Vector3(x, pistonPinY, cylinderPinZ);
        positionBeam(connectingRods[index], pinPoint, pistonPoint);
      });
      this.camera.position.x = 11.5 + Math.sin(progress * Math.PI) * 1.1;
      this.camera.position.z = 24 - progress * 1.2;
      this.camera.lookAt(0, -0.15, 0.3);
    });
  }

  private buildComputingScene() {
    this.scene.background = new THREE.Color("#b1c0c3");
    this.scene.fog = new THREE.Fog("#b1c0c3", 24, 58);
    const board = this.material("#394b50", 0.58, undefined, 0.42);
    const nodeMaterials = [
      this.material("#c18f50", 0.3, undefined, 0.58),
      this.material("#aebbb9", 0.32, undefined, 0.68),
      this.material("#70838a", 0.35, undefined, 0.58),
    ];
    const wireMaterial = this.material("#727f7d", 0.44, undefined, 0.5);
    const pulseMaterial = new THREE.MeshStandardMaterial({
      color: "#f4d49a",
      emissive: "#c58d43",
      emissiveIntensity: 0.8,
      roughness: 0.28,
    });
    this.ownedMaterials.add(pulseMaterial);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      this.material("#707976", 0.96, createSurfaceTexture("#707976", this.title, "concrete")),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.8;
    floor.receiveShadow = true;
    this.scene.add(floor);
    addBox(this.scene, new THREE.Vector3(8.8, 0.42, 4.8), new THREE.Vector3(0, -2.48, 0), board);

    const layerY = [-1.42, -0.46, 0.46, 1.42];
    const layerX = [-3.15, 0, 3.15];
    const nodes = layerX.map((x, layerIndex) =>
      layerY.map((y, nodeIndex) => {
        const node = new THREE.Mesh(
          new THREE.SphereGeometry(0.23 + (nodeIndex % 2) * 0.025, 20, 16),
          nodeMaterials[layerIndex],
        );
        node.position.set(x, y, 1.35);
        node.castShadow = true;
        this.scene.add(node);
        return node;
      }),
    );
    const paths: THREE.CatmullRomCurve3[] = [];
    for (let layer = 0; layer < layerX.length - 1; layer += 1) {
      for (let source = 0; source < layerY.length; source += 1) {
        for (let target = 0; target < layerY.length; target += 1) {
          const start = nodes[layer][source].position.clone();
          const end = nodes[layer + 1][target].position.clone();
          const curve = new THREE.CatmullRomCurve3([
            start,
            new THREE.Vector3(
              (start.x + end.x) / 2,
              (start.y + end.y) / 2 + (source - target) * 0.08,
              start.z + 0.16,
            ),
            end,
          ]);
          paths.push(curve);
          this.scene.add(new THREE.Mesh(
            new THREE.TubeGeometry(curve, 18, 0.018, 5, false),
            wireMaterial,
          ));
        }
      }
    }

    const pulses = Array.from({ length: 7 }, (_, index) => {
      const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 12), pulseMaterial);
      this.scene.add(pulse);
      return { pulse, path: paths[(index * 5 + 2) % paths.length], offset: index / 7 };
    });
    const processor = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.22, 1.05),
      this.material("#7f8e90", 0.3, undefined, 0.62),
    );
    processor.position.set(3.15, -1.89, 1.35);
    processor.castShadow = true;
    this.scene.add(processor);

    this.camera.position.set(10, 7.5, 24);
    this.camera.lookAt(0, -0.25, 0);
    const phaseOffset = this.random();
    this.animated.push((time, progress) => {
      pulses.forEach(({ pulse, path, offset }) => {
        pulse.position.copy(path.getPointAt((time * 0.18 + offset + phaseOffset) % 1));
      });
      this.camera.position.x = 10 + Math.sin(progress * Math.PI) * 1.2;
      this.camera.position.z = 24 - progress * 1.1;
      this.camera.lookAt(0, -0.25, 0);
    });
  }

  private buildMaterialsScene() {
    this.scene.background = new THREE.Color("#b5c0bd");
    this.scene.fog = new THREE.Fog("#b5c0bd", 24, 58);
    const caseMetal = this.material("#59666a", 0.42, undefined, 0.62);
    const graphite = this.material("#4f5b5e", 0.72, undefined, 0.22);
    const cathode = this.material("#84918e", 0.6, undefined, 0.38);
    const copper = this.material("#bd8750", 0.36, undefined, 0.72);
    const separator = this.material("#e1ded1", 0.82);
    const ionMaterial = new THREE.MeshStandardMaterial({
      color: "#e5bd75",
      emissive: "#b57a32",
      emissiveIntensity: 0.66,
      roughness: 0.32,
    });
    this.ownedMaterials.add(ionMaterial);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      this.material("#727874", 0.96, createSurfaceTexture("#727874", this.title, "concrete")),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -3.2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    addBox(this.scene, new THREE.Vector3(7.5, 4.15, 2.7), new THREE.Vector3(0, -0.72, 0), caseMetal);
    addBox(this.scene, new THREE.Vector3(6.65, 3.45, 0.16), new THREE.Vector3(0, -0.72, 1.48), separator);
    addBox(this.scene, new THREE.Vector3(2.55, 2.95, 0.44), new THREE.Vector3(-1.82, -0.72, 1.64), graphite);
    addBox(this.scene, new THREE.Vector3(0.18, 3.05, 0.64), new THREE.Vector3(0, -0.72, 1.78), separator);
    addBox(this.scene, new THREE.Vector3(2.55, 2.95, 0.44), new THREE.Vector3(1.82, -0.72, 1.64), cathode);

    for (let layer = 0; layer < 5; layer += 1) {
      const z = 1.48 + layer * 0.08;
      addBox(
        this.scene,
        new THREE.Vector3(2.24, 0.065, 0.045),
        new THREE.Vector3(-1.82, -1.75 + layer * 0.52, z),
        copper,
      );
      addBox(
        this.scene,
        new THREE.Vector3(2.24, 0.065, 0.045),
        new THREE.Vector3(1.82, -1.75 + layer * 0.52, z),
        copper,
      );
    }

    const ionPaths = Array.from({ length: 5 }, (_, index) => {
      const y = -1.65 + index * 0.46;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.95, y, 2.04),
        new THREE.Vector3(-1.55, y + 0.14, 2.08),
        new THREE.Vector3(0.1, y - 0.12, 2.08),
        new THREE.Vector3(1.55, y, 2.04),
      ]);
      const ion = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), ionMaterial);
      this.scene.add(ion);
      return { curve, ion, offset: index / 5 };
    });
    addBox(this.scene, new THREE.Vector3(0.65, 0.42, 0.55), new THREE.Vector3(-2.2, 1.57, 0.2), copper);
    addBox(this.scene, new THREE.Vector3(0.65, 0.42, 0.55), new THREE.Vector3(2.2, 1.57, 0.2), caseMetal);
    const terminal = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.42, 20), copper);
    terminal.position.set(-2.2, 1.99, 0.2);
    this.scene.add(terminal);
    const secondTerminal = terminal.clone();
    secondTerminal.position.x = 2.2;
    secondTerminal.material = caseMetal;
    this.scene.add(secondTerminal);

    this.camera.position.set(10.5, 7.6, 24);
    this.camera.lookAt(0, -0.25, 0.4);
    const phaseOffset = this.random();
    this.animated.push((time, progress) => {
      ionPaths.forEach(({ curve, ion, offset }) => {
        ion.position.copy(curve.getPointAt((time * 0.12 + offset + phaseOffset) % 1));
      });
      this.camera.position.x = 10.5 + Math.sin(progress * Math.PI) * 1.2;
      this.camera.position.z = 24 - progress * 1.15;
      this.camera.lookAt(0, -0.25, 0.4);
    });
  }

  private buildMechanicalScene() {
    this.scene.background = new THREE.Color("#a7b5bb");
    this.scene.fog = new THREE.Fog("#a7b5bb", 22, 50);
    const steelTexture = createSurfaceTexture("#65727a", this.title, "steel");
    const darkTexture = createSurfaceTexture("#39444a", this.title, "steel");
    const steel = this.material("#b8c1c3", 0.38, steelTexture, 0.7);
    const darkSteel = this.material("#56646b", 0.52, darkTexture, 0.66);
    const brass = this.material("#d0a45d", 0.35, undefined, 0.62);
    const casing = this.material("#718088", 0.56, steelTexture, 0.48);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 28),
      this.material("#5d625f", 0.96, createSurfaceTexture("#5d625f", this.title, "concrete")),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.5;
    floor.receiveShadow = true;
    this.scene.add(floor);

    addBox(this.scene, new THREE.Vector3(8.2, 6.6, 3.1), new THREE.Vector3(0, -0.6, 0), casing);
    addBox(
      this.scene,
      new THREE.Vector3(6.4, 4.8, 0.3),
      new THREE.Vector3(0, -0.6, 1.72),
      this.material("#aab4b5", 0.82, undefined, 0.3),
    );

    const gearMaterial = brass;
    const gearMeshes: THREE.Mesh[] = [];
    const gearProfiles = [
      [14, 12, 10],
      [16, 12, 8],
      [12, 10, 8],
    ];
    const gearTeeth = gearProfiles[Math.floor(this.random() * gearProfiles.length)];
    const gearSpecs = gearTeeth.map((teeth) => ({
      x: 0,
      y: -0.65,
      radius: teeth * 0.08,
      teeth,
    }));
    const centerSpan = gearSpecs[0].radius + 2 * gearSpecs[1].radius + gearSpecs[2].radius;
    gearSpecs[0].x = -centerSpan / 2;
    gearSpecs[1].x = gearSpecs[0].x + gearSpecs[0].radius + gearSpecs[1].radius;
    gearSpecs[2].x = gearSpecs[1].x + gearSpecs[1].radius + gearSpecs[2].radius;
    for (const gear of gearSpecs) {
      const mesh = new THREE.Mesh(createGearGeometry(gear.teeth, gear.radius * 0.82, gear.radius, 0.26), gearMaterial);
      mesh.position.set(gear.x, gear.y, 1.95);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      gearMeshes.push(mesh);

      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.42, 24), darkSteel);
      axle.rotation.x = Math.PI / 2;
      axle.position.set(gear.x, gear.y, 2.16);
      axle.castShadow = true;
      this.scene.add(axle);
    }

    const drivenGear = gearSpecs[2];
    const sliderX = drivenGear.x + drivenGear.radius + 0.45;
    const sliderZ = 2.27;
    const crankRadius = Math.min(0.34, drivenGear.radius * 0.42);
    const connectingRodLength = drivenGear.radius + 0.95;
    addBox(
      this.scene,
      new THREE.Vector3(0.62, 3.3, 0.34),
      new THREE.Vector3(sliderX, -0.65, 1.86),
      darkSteel,
    );
    const piston = new THREE.Group();
    addBox(piston, new THREE.Vector3(0.52, 0.38, 0.3), new THREE.Vector3(0, 0, 0), steel);
    const pistonRod = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.88, 20), brass);
    pistonRod.position.y = 0.61;
    pistonRod.castShadow = true;
    piston.add(pistonRod);
    this.scene.add(piston);

    const connectingRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, connectingRodLength, 16),
      steel,
    );
    connectingRod.castShadow = true;
    this.scene.add(connectingRod);

    const crankPin = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 12), brass);
    crankPin.castShadow = true;
    this.scene.add(crankPin);

    const bolts = this.material("#303a40", 0.5, undefined, 0.7);
    const boltCount = 18 + Math.floor(this.random() * 7);
    for (let index = 0; index < boltCount; index += 1) {
      const angle = (index / boltCount) * Math.PI * 2;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12), bolts);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(Math.cos(angle) * 2.1, Math.sin(angle) * 2.1 - 0.6, 1.95);
      this.scene.add(bolt);
    }

    addBox(this.scene, new THREE.Vector3(0.18, 6.2, 0.42), new THREE.Vector3(-4.22, -0.55, 0.05), darkSteel);
    addBox(this.scene, new THREE.Vector3(0.18, 6.2, 0.42), new THREE.Vector3(4.22, -0.55, 0.05), darkSteel);
    const cameraX = 12.8 + (this.random() - 0.5) * 2;
    const cameraZ = 25 + (this.random() - 0.5) * 2;
    this.camera.position.set(cameraX, 9.6, cameraZ);
    this.camera.lookAt(0, -0.25, 0);

    const driverPhase = Math.floor(this.random() * gearSpecs[0].teeth) *
      Math.PI * 2 / gearSpecs[0].teeth;
    this.animated.push((time, progress) => {
      const driverAngle = driverPhase + time * 0.65;
      const secondAngle =
        Math.PI - 3 * Math.PI / (4 * gearSpecs[1].teeth) -
        driverAngle * gearSpecs[0].teeth / gearSpecs[1].teeth;
      const thirdAngle = Math.PI + driverAngle * gearSpecs[0].teeth / gearSpecs[2].teeth;
      gearMeshes[0].rotation.z = driverAngle;
      gearMeshes[1].rotation.z = secondAngle;
      gearMeshes[2].rotation.z = thirdAngle;

      const crankX = drivenGear.x + Math.cos(thirdAngle) * crankRadius;
      const crankY = drivenGear.y + Math.sin(thirdAngle) * crankRadius;
      const horizontalDistance = sliderX - crankX;
      const sliderOffset = Math.sqrt(Math.max(
        0,
        connectingRodLength ** 2 - horizontalDistance ** 2,
      ));
      const sliderY = crankY + sliderOffset;
      const crankPoint = new THREE.Vector3(crankX, crankY, sliderZ);
      const sliderPoint = new THREE.Vector3(sliderX, sliderY, sliderZ);
      const rodDirection = sliderPoint.clone().sub(crankPoint);
      connectingRod.position.copy(crankPoint).add(sliderPoint).multiplyScalar(0.5);
      connectingRod.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        rodDirection.normalize(),
      );
      crankPin.position.copy(crankPoint);
      piston.position.copy(sliderPoint);
      this.camera.position.x = cameraX + Math.sin(progress * Math.PI) * 0.6;
      this.camera.position.z = cameraZ - progress * 1.4;
      this.camera.lookAt(0, -0.25, 0);
    });
  }

  renderFrame(
    context: CanvasRenderingContext2D,
    segments: string[],
    elapsed: number,
    duration: number,
  ) {
    const progress = Math.min(1, elapsed / duration);
    if (this.renderer) {
      this.animated.forEach((update) => update(elapsed, progress));
      this.renderer.render(this.scene, this.camera);
      context.drawImage(this.renderer.domElement, 0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    } else if (this.sceneKind === "foundation") {
      drawSoftwareConstruction(context, elapsed, progress);
    } else {
      drawSoftwareMechanism(context, elapsed, progress, this.sceneKind);
    }
    this.drawTypography(context, segments, progress);
  }

  private drawTypography(context: CanvasRenderingContext2D, segments: string[], progress: number) {
    const topShade = context.createLinearGradient(0, 0, 0, 270);
    topShade.addColorStop(0, "rgba(16, 24, 29, 0.66)");
    topShade.addColorStop(1, "rgba(16, 24, 29, 0)");
    context.fillStyle = topShade;
    context.fillRect(0, 0, FRAME_WIDTH, 270);

    const lowerShade = context.createLinearGradient(0, 850, 0, FRAME_HEIGHT);
    lowerShade.addColorStop(0, "rgba(12, 17, 20, 0)");
    lowerShade.addColorStop(0.34, "rgba(12, 17, 20, 0.72)");
    lowerShade.addColorStop(1, "rgba(12, 17, 20, 0.94)");
    context.fillStyle = lowerShade;
    context.fillRect(0, 850, FRAME_WIDTH, FRAME_HEIGHT - 850);

    context.save();
    context.textAlign = "left";
    context.fillStyle = "#e8c27d";
    context.font = `700 16px ${FRAME_FONT}`;
    context.fillText(SCENE_LABELS[this.sceneKind], 48, 72);
    context.fillStyle = "rgba(255,255,255,0.92)";
    context.font = `800 40px ${FRAME_FONT}`;
    context.shadowColor = "rgba(0,0,0,0.35)";
    context.shadowBlur = 14;
    const titleLines = wrapCaption(context, this.title, FRAME_WIDTH - 96).slice(0, 2);
    titleLines.forEach((line, index) => context.fillText(line, 48, 134 + index * 50));

    const segmentLengths = segments.map((segment) => Math.max(1, Array.from(segment).length));
    const totalLength = segmentLengths.reduce((total, length) => total + length, 0);
    let captionPosition = Math.min(progress, 1) * totalLength;
    let segmentIndex = 0;
    while (
      segmentIndex < segmentLengths.length - 1 &&
      captionPosition >= segmentLengths[segmentIndex]
    ) {
      captionPosition -= segmentLengths[segmentIndex];
      segmentIndex += 1;
    }
    const caption = segments[segmentIndex] ?? "";
    context.font = `800 36px ${FRAME_FONT}`;
    context.textAlign = "center";
    context.fillStyle = "#fffdf8";
    context.shadowColor = "rgba(0,0,0,0.74)";
    context.shadowBlur = 12;
    const captionLines = wrapCaption(context, caption, FRAME_WIDTH - 96).slice(0, 3);
    captionLines.forEach((line, index) => {
      context.fillStyle = index === 0 ? "#f4d49a" : "#fffdf8";
      context.fillText(line, FRAME_WIDTH / 2, 1082 + index * 48);
    });

    context.shadowBlur = 0;
    context.fillStyle = "rgba(255,255,255,0.28)";
    context.fillRect(48, 1228, FRAME_WIDTH - 96, 2);
    context.fillStyle = "#e8c27d";
    context.fillRect(48, 1228, (FRAME_WIDTH - 96) * progress, 2);
    context.restore();
  }

  dispose() {
    if (this.renderer) {
      this.scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
      });
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
    this.ownedMaterials.forEach((material) => material.dispose());
    this.ownedTextures.forEach((texture) => texture.dispose());
  }
}
