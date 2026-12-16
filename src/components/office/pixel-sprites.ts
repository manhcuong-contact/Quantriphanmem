import * as THREE from 'three';

export type PixelRole =
  | 'forecast'
  | 'sourcing'
  | 'po_negotiation'
  | 'auditor'
  | 'director'
  | 'barista'
  | 'warehouse_helper';

const ROLE_PALETTES: Record<
  PixelRole,
  {
    hair: string;
    shirt: string;
    apron: string;
    accent: string;
    glasses?: boolean;
    hat?: string;
    headset?: string;
    tie?: string;
    blazer?: boolean;
  }
> = {
  forecast: {
    hair: '#231914',
    shirt: '#F5EBDD',
    apron: '#2F5D50',
    accent: '#75C5A9',
    headset: '#75C5A9',
  },
  sourcing: {
    hair: '#3B2318',
    shirt: '#FCF8F2',
    apron: '#A96837',
    accent: '#F1C16C',
    glasses: true,
  },
  po_negotiation: {
    hair: '#1E1512',
    shirt: '#EFE4D6',
    apron: '#6E472B',
    accent: '#D99B62',
    tie: '#D99B62',
  },
  auditor: {
    hair: '#2B1B14',
    shirt: '#FCF8F2',
    apron: '#3B2A20',
    accent: '#75C5A9',
    glasses: true,
    tie: '#75C5A9',
  },
  director: {
    hair: '#1A120E',
    shirt: '#FCF8F2',
    apron: '#1F3F36',
    accent: '#D8A657',
    tie: '#D8A657',
    blazer: true,
  },
  barista: {
    hair: '#2D1D16',
    shirt: '#FCF8F2',
    apron: '#A96837',
    accent: '#3B2A20',
    hat: '#3B2A20',
  },
  warehouse_helper: {
    hair: '#221712',
    shirt: '#D9C5AD',
    apron: '#2F5D50',
    accent: '#D99B26',
    hat: '#2F5D50',
  },
};

/**
 * Vẽ nhân vật pixel-art chibi có đồng phục/phụ kiện riêng cho từng vai trò.
 */
export function createPixelCharacterTexture(role: PixelRole): THREE.CanvasTexture {
  const w = 24;
  const h = 32;
  const scale = 8;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const pal = ROLE_PALETTES[role];
  const px = (x: number, y: number, pw: number, ph: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x * scale, y * scale, pw * scale, ph * scale);
  };

  const outline = '#241912';
  const skin = '#EFC4A1';

  px(7, 2, 10, 9, outline);
  px(6, 6, 1, 3, outline);
  px(17, 6, 1, 3, outline);
  px(5, 13, 14, 12, outline);
  px(7, 24, 5, 6, outline);
  px(13, 24, 5, 6, outline);
  px(6, 29, 6, 2, outline);
  px(13, 29, 6, 2, outline);

  if (pal.hat) {
    px(8, 2, 8, 3, pal.hat);
    px(6, 4, 12, 2, pal.hat);
    px(7, 5, 10, 1, pal.accent);
  } else {
    px(8, 2, 8, 2, pal.hair);
    px(7, 3, 10, 2, pal.hair);
    px(7, 5, 2, 3, pal.hair);
    px(15, 5, 2, 3, pal.hair);
    px(9, 5, 6, 1, pal.hair);
  }

  px(8, 5, 8, 6, skin);
  px(7, 7, 1, 2, skin);
  px(16, 7, 1, 2, skin);
  px(10, 8, 1, 1, outline);
  px(14, 8, 1, 1, outline);
  px(11, 10, 2, 1, '#A65D4D');

  if (pal.glasses) {
    px(9, 7, 3, 2, '#4B382D');
    px(13, 7, 3, 2, '#4B382D');
    px(12, 8, 1, 1, '#4B382D');
    px(10, 8, 1, 1, skin);
    px(14, 8, 1, 1, skin);
  }

  if (pal.headset) {
    px(6, 6, 1, 4, pal.headset);
    px(6, 9, 3, 1, pal.headset);
    px(16, 6, 1, 3, pal.headset);
  }

  px(8, 12, 8, 1, pal.shirt);
  px(6, 13, 12, 10, pal.blazer ? pal.apron : pal.shirt);
  px(5, 14, 2, 7, pal.blazer ? pal.apron : pal.shirt);
  px(17, 14, 2, 7, pal.blazer ? pal.apron : pal.shirt);

  if (pal.blazer) {
    px(11, 13, 2, 10, pal.shirt);
    px(12, 14, 1, 6, pal.tie ?? pal.accent);
  } else {
    px(8, 15, 8, 8, pal.apron);
    px(8, 14, 2, 2, pal.apron);
    px(14, 14, 2, 2, pal.apron);
    px(9, 17, 6, 1, pal.accent);
    px(9, 20, 2, 2, '#D8B388');
  }

  if (pal.tie && !pal.blazer) {
    px(11, 13, 2, 6, pal.tie);
  }
  if (role === 'sourcing' || role === 'auditor' || role === 'director') {
    px(7, 16, 2, 2, pal.accent);
  }

  px(8, 24, 3, 5, '#514137');
  px(14, 24, 3, 5, '#514137');
  px(6, 29, 6, 2, '#30231C');
  px(13, 29, 6, 2, '#30231C');

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tạo màn hình hiển thị số liệu sắc nét gắn trên tường mỗi khu vực.
 */
export function createScreenTexture(
  title: string,
  subtitle: string,
  accentColor: string,
  bars: number[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1E242B';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 240);

  ctx.fillStyle = '#FCF8F2';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(title, 28, 56);

  ctx.fillStyle = accentColor;
  ctx.font = '600 18px sans-serif';
  ctx.fillText(subtitle, 28, 90);

  const barColors = ['#6CE0C8', '#B9783F', '#2F5D50', '#F5EBDD', '#E09F5A'];
  bars.forEach((val, idx) => {
    const bh = Math.max(16, Math.min(110, val));
    const bx = 34 + idx * 86;
    const by = 224 - bh;
    ctx.fillStyle = barColors[idx % barColors.length];
    ctx.fillRect(bx, by, 54, bh);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Biển tên khu vực đặt sát mặt sàn kiểu diorama (`KV 1 · KHO & DỰ BÁO`).
 */
export function createFloorSignTexture(label: string, accentColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FCF8F2';
  ctx.fillRect(0, 0, 512, 96);

  ctx.strokeStyle = '#3B2A20';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 88);

  ctx.fillStyle = accentColor;
  ctx.fillRect(14, 16, 12, 64);

  ctx.fillStyle = '#3B2A20';
  ctx.font = 'bold 30px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 42, 49);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sàn gạch có lưới mảnh kiểu văn phòng kiến trúc sạch sẽ.
 */
export function createTileFloorTexture(baseHex: string, lineHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
