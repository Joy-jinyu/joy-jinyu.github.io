export function createParticleModels(T) {
  const exhibits = [
    { id: 'market', name: 'Market', detail: 'A market chart with raised candlesticks.', build: buildMarket },
    { id: 'blog', name: 'Blog', detail: 'A folded newspaper with a feature story.', build: buildBlog },
    { id: 'markdown', name: 'Markdown', detail: 'An open journal with two entries.', build: buildBook, particles: 26000 },
    { id: 'notes', name: 'Notes', detail: 'A stack of handwritten index cards.', build: buildNotes },
    { id: 'resume', name: 'Resume', detail: 'A one-page résumé with an experience timeline.', build: buildResume }
  ];
  const serif = 'Georgia, "Times New Roman", serif';
  const sans = 'system-ui, sans-serif';
  let studioEnvironment;

  function getCSSColor(name) {
    return new T.Color(getComputedStyle(document.documentElement).getPropertyValue('--model-' + name).trim());
  }

  function surfaceMaterial(color, options = {}) {
    return new T.MeshStandardMaterial({ color, roughness: 0.82, transparent: true, side: T.DoubleSide, ...options });
  }

  function paintedSurface(renderer, width, height, color, draw, options) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#' + color.getHexString();
    ctx.fillRect(0, 0, width, height);
    draw(ctx, width, height);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return surfaceMaterial(0xffffff, { map, ...options });
  }

  function lettering(ctx, text, x, y, font, color) {
    ctx.font = font;
    ctx.fillStyle = '#' + color.getHexString();
    ctx.fillText(text, x, y);
  }

  function box(solid, material, width, height, depth, x, y, z) {
    const mesh = new T.Mesh(new T.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    solid.add(mesh);
    return mesh;
  }

  function roundedOutline(width, depth, radius) {
    const x = width / 2, y = depth / 2;
    const shape = new T.Shape();
    shape.moveTo(-x + radius, -y);
    shape.lineTo(x - radius, -y);
    shape.quadraticCurveTo(x, -y, x, -y + radius);
    shape.lineTo(x, y - radius);
    shape.quadraticCurveTo(x, y, x - radius, y);
    shape.lineTo(-x + radius, y);
    shape.quadraticCurveTo(-x, y, -x, y - radius);
    shape.lineTo(-x, -y + radius);
    shape.quadraticCurveTo(-x, -y, -x + radius, -y);
    return shape;
  }

  function roundedLayer(solid, material, width, height, depth, radius, bevel, x, y, z, angle = 0) {
    const innerHeight = height - 2 * bevel;
    const shape = roundedOutline(width - 2 * bevel, depth - 2 * bevel, radius - bevel);
    const geometry = new T.ExtrudeGeometry(shape, {
      depth: innerHeight, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6
    });
    geometry.translate(0, 0, -innerHeight / 2);
    geometry.rotateX(-Math.PI / 2);
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = angle;
    solid.add(mesh);
  }

  function reflectionPanel() {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 192;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#' + getCSSColor('graphite').getHexString();
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const lightColor = '#' + getCSSColor('ink').getHexString();
    for (const [x, y, width, height, opacity] of [[95, 49, 62, 36, 1], [263, 58, 35, 25, 0.83], [338, 105, 54, 14, 0.47]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(width, height);
      const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      light.addColorStop(0, lightColor);
      light.addColorStop(0.5, lightColor);
      light.addColorStop(1, lightColor + '00');
      ctx.globalAlpha = opacity;
      ctx.fillStyle = light;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.mapping = T.EquirectangularReflectionMapping;
    return map;
  }

  function horizontalPage(solid, material, width, depth, x, y, z, angle = 0, radius = 0) {
    const geometry = radius ? new T.ShapeGeometry(roundedOutline(width, depth, radius), 8) : new T.PlaneGeometry(width, depth);
    if (radius) {
      const positions = geometry.getAttribute('position');
      const uv = geometry.getAttribute('uv');
      for (let i = 0; i < positions.count; i++) {
        uv.setXY(i, 0.5 + positions.getX(i) / width, 0.5 + positions.getY(i) / depth);
      }
    }
    const mesh = new T.Mesh(geometry, material);
    mesh.rotation.set(-Math.PI / 2, 0, angle, 'YXZ');
    mesh.position.set(x, y, z);
    solid.add(mesh);
  }

  function buildMarket(solid, renderer, accent) {
    const background = getCSSColor('bg');
    const ink = getCSSColor('ink');
    const line = getCSSColor('line');
    const chart = paintedSurface(renderer, 1120, 720, background, ctx => {
      const glass = ctx.createLinearGradient(0, 0, 1120, 720);
      glass.addColorStop(0, '#' + line.clone().lerp(accent, 0.14).getHexString());
      glass.addColorStop(0.55, '#' + background.getHexString());
      glass.addColorStop(1, '#' + background.clone().lerp(accent, 0.065).getHexString());
      ctx.fillStyle = glass;
      ctx.fillRect(0, 0, 1120, 720);
      lettering(ctx, 'MARKET DECK', 64, 102, '700 54px ' + sans, ink);
      lettering(ctx, 'OHLC  /  SAMPLE DATA', 66, 151, '600 23px ' + sans, accent);
      ctx.fillStyle = '#' + line.getHexString();
      for (let row = 0; row < 5; row++) ctx.fillRect(65, 225 + row * 78, 989, 2);
      lettering(ctx, 'OPEN', 65, 649, '600 26px ' + sans, ink);
      lettering(ctx, 'CLOSE', 959, 649, '600 26px ' + sans, ink);
    }, { roughness: 0.24, envMapIntensity: 0.36 });
    const aluminum = surfaceMaterial(getCSSColor('silver'), { metalness: 0.78, roughness: 0.28, envMapIntensity: 1.65 });
    roundedLayer(solid, aluminum, 3.63, 0.13, 2.33, 0.18, 0.036, 0, -0.063, 0);
    roundedLayer(solid, surfaceMaterial(background, { roughness: 0.5 }), 3.52, 0.038, 2.22, 0.15, 0.009, 0, 0.012, 0);
    horizontalPage(solid, chart, 3.44, 2.14, 0, 0.032, 0, 0, 0.132);

    const glassMaterial = color => new T.MeshPhysicalMaterial({
      color, roughness: 0.19, metalness: 0.26, clearcoat: 1, clearcoatRoughness: 0.18,
      transparent: true, opacity: 0.83, emissive: color, emissiveIntensity: 0.09
    });
    const up = glassMaterial(accent);
    const down = glassMaterial(getCSSColor('market-down'));
    const candles = [
      [0.47, 0.20, 0.16], [0.58, 0.24, 0.12], [0.38, 0.29, 0.16],
      [0.23, 0.34, 0.21], [0.34, 0.23, 0.15], [0.10, 0.41, 0.21],
      [-0.04, 0.52, 0.16], [0.16, 0.35, 0.14], [-0.24, 0.61, 0.21]
    ];
    candles.forEach(([z, height, length], i) => {
      const x = -1.34 + i * 0.33;
      const material = i === 1 || i === 4 || i === 7 ? down : up;
      box(solid, material, 0.023, 0.018, length + 0.19, x, 0.047, z);
      roundedLayer(solid, material, 0.124, height, length, 0.026, 0.012, x, height / 2 + 0.05, z);
    });
  }

  function buildBlog(solid, renderer, accent) {
    const paper = getCSSColor('vellum');
    const ink = getCSSColor('bg');
    const subdued = getCSSColor('line');
    const print = paintedSurface(renderer, 1040, 790, paper, ctx => {
      lettering(ctx, 'PAIRWISE JOURNAL', 72, 114, '700 78px ' + serif, ink);
      ctx.fillStyle = '#' + subdued.getHexString();
      ctx.fillRect(73, 145, 892, 4);
      lettering(ctx, 'DESIGN & ENGINEERING', 74, 195, '700 24px ' + sans, subdued);
      lettering(ctx, 'Small choices,', 73, 282, '700 66px ' + serif, ink);
      lettering(ctx, 'better interfaces', 73, 354, '700 66px ' + serif, ink);
      const columns = [
        ['A good interface usually', 'starts with a small decision.', 'Where should focus go?', 'What can wait until later?', 'The answers add up.'],
        ['We build and test those', 'decisions one at a time.', 'The work is in making', 'the next step feel clear', 'when it matters most.']
      ];
      columns.forEach((lines, i) => {
        const x = 74 + 466 * i;
        lines.forEach((line, row) => lettering(ctx, line, x, 465 + 49 * row, '35px ' + serif, ink));
      });
      lettering(ctx, 'FIELD NOTES', 74, 741, '700 24px ' + sans, subdued);
    });
    const backing = surfaceMaterial(accent.clone().lerp(paper, 0.74));
    for (const [offset, material] of [[0, backing], [0.018, backing], [0.037, print]]) {
      const geometry = new T.PlaneGeometry(3.48 + offset, 2.50 + offset, 48, 26);
      const vertices = geometry.getAttribute('position');
      for (let i = 0; i < vertices.count; i++) {
        const x = vertices.getX(i);
        const depth = vertices.getY(i);
        const fold = 0.15 * Math.exp(-Math.abs(depth - 0.16) * 2.25);
        const turn = 0.50 * Math.max(0, (x + depth - 2.04) / 0.96) ** 2;
        const edge = 0.028 * Math.sin(x * 2.5 + depth * 3.4) * (Math.abs(depth) / 1.25) ** 2;
        vertices.setZ(i, fold + turn + edge);
      }
      geometry.computeVertexNormals();
      const sheet = new T.Mesh(geometry, material);
      sheet.rotation.set(-Math.PI / 2, 0, 0.14, 'YXZ');
      sheet.position.set(offset * 1.2 - 0.024, 0.12 + offset, -0.035 + offset * 1.4);
      solid.add(sheet);
    }
  }

  function buildNotes(solid, renderer, accent) {
    const paper = getCSSColor('ivory');
    const ink = getCSSColor('bg');
    const handwriting = '"Bradley Hand", "Segoe Print", Georgia, serif';
    const cards = [
      { x: -0.53, y: -0.042, z: 0.14, angle: 0.24, title: 'Ideas', tabColor: accent },
      { x: 0.49, y: 0.033, z: 0.16, angle: -0.23, title: 'Drafts', tabColor: getCSSColor('blog-accent') },
      { x: 0, y: 0.125, z: -0.11, angle: 0.07, title: 'Field notes', tabColor: getCSSColor('resume-accent') }
    ];
    for (const [i, { x, y, z, angle, title, tabColor }] of cards.entries()) {
      const color = paper.clone().lerp(tabColor, i === 2 ? 0 : 0.26);
      roundedLayer(solid, surfaceMaterial(color), 2.52, 0.038, 1.72, 0.10, 0.009, x, y, z, angle);
      const tabX = -0.73 + i * 0.69;
      const tabZ = -0.89;
      const tab = new T.MeshPhysicalMaterial({
        color: tabColor, roughness: 0.34, clearcoat: 0.68, transparent: true, opacity: 0.77
      });
      roundedLayer(solid, tab, 0.47, 0.030, 0.32, 0.065, 0.007,
        x + tabX * Math.cos(angle) + tabZ * Math.sin(angle), y + 0.024,
        z - tabX * Math.sin(angle) + tabZ * Math.cos(angle), angle);
      const print = paintedSurface(renderer, 780, 520, color, ctx => {
        lettering(ctx, title, 63, 107, '700 73px ' + handwriting, ink);
        if (i === 2) {
          ctx.globalAlpha = 0.2;
          ctx.fillStyle = '#' + tabColor.clone().lerp(ink, 0.55).getHexString();
          for (let row = 0; row < 4; row++) ctx.fillRect(63, 218 + row * 75, 650, 2);
          ctx.globalAlpha = 1;
          const lines = ['Notice where people hesitate.', 'Keep the useful details.', 'Then write the next step down.'];
          lines.forEach((line, row) => lettering(ctx, line, 66, 207 + 75 * row, '46px ' + handwriting, ink));
        }
      });
      horizontalPage(solid, print, 2.49, 1.69, x, y + 0.0195, z, angle, 0.085);
    }
  }

  function buildResume(solid, renderer, accent) {
    const paper = getCSSColor('vellum');
    const ink = getCSSColor('bg');
    const board = getCSSColor('line');
    const print = paintedSurface(renderer, 760, 940, paper, ctx => {
      lettering(ctx, 'Joy', 79, 177, '700 116px ' + serif, ink);
      lettering(ctx, 'FRONTEND ENGINEER', 83, 240, '700 35px ' + sans, board);
      ctx.fillStyle = '#' + board.getHexString();
      ctx.fillRect(83, 291, 592, 4);
      ctx.fillRect(93, 408, 4, 390);
      lettering(ctx, 'EXPERIENCE', 83, 364, '700 26px ' + sans, board);
      const posts = [
        ['2025–', 'AI agent platform'],
        ['2022–2025', 'Low-code tools'],
        ['2020–2022', 'E-commerce'],
        ['2017–2020', 'Full-stack web']
      ];
      posts.forEach(([date, label], i) => {
        const y = 450 + i * 106;
        ctx.fillStyle = '#' + board.getHexString();
        ctx.beginPath();
        ctx.arc(95, y - 10, 9, 0, Math.PI * 2);
        ctx.fill();
        lettering(ctx, date, 129, y, '600 26px ' + sans, board);
        lettering(ctx, label, 129, y + 40, '39px ' + serif, ink);
      });
    });
    const aluminum = surfaceMaterial(getCSSColor('graphite').lerp(accent, 0.18), {
      roughness: 0.46, metalness: 0.66, envMapIntensity: 1.5
    });
    roundedLayer(solid, aluminum, 2.26, 0.075, 2.93, 0.16, 0.023, 0, -0.025, 0);
    roundedLayer(solid, surfaceMaterial(paper), 2.05, 0.024, 2.66, 0.05, 0.005, 0, 0.024, 0.014);
    horizontalPage(solid, print, 2.031, 2.641, 0, 0.037, 0.014, 0, 0.041);
    const clip = surfaceMaterial(getCSSColor('silver').lerp(accent, 0.20), { roughness: 0.22, metalness: 0.8, envMapIntensity: 1.75 });
    roundedLayer(solid, clip, 0.80, 0.10, 0.25, 0.085, 0.037, 0, 0.098, -1.29);
    roundedLayer(solid, clip, 0.46, 0.08, 0.17, 0.063, 0.028, 0, 0.149, -1.32);
    roundedLayer(solid, surfaceMaterial(board), 0.32, 0.012, 0.031, 0.012, 0.004, 0, 0.19, -1.305);
  }

  function buildBook(solid, renderer, accentColor) {
    const coverColor = getCSSColor('leather');
    const pageColor = getCSSColor('ivory');
    const leafEdges = surfaceMaterial(pageColor.clone().lerp(accentColor, 0.68), { roughness: 0.92 });
    const leather = surfaceMaterial(coverColor, { roughness: 0.66, envMapIntensity: 0.72 });
    const seam = surfaceMaterial(coverColor.clone().lerp(accentColor, 0.48), { roughness: 0.55 });
    const gilding = new T.LineBasicMaterial({ color: accentColor, transparent: true, opacity: 0.63 });
    const journal = [
      {
        folio: '01 / THE FERRY · 06:40',
        title: 'The far bank',
        lines: [
          'By the time we pushed off,',
          'the rain had thinned to a mist.',
          'A dog followed the ferry',
          'along the bank until it ran',
          'out of stones to stand on.'
        ],
        closing: ['“Leave a little room', 'for what you hear.”']
      },
      {
        folio: '02 / THE TEA SHOP · 07:15',
        title: 'At the tea shop',
        lines: [
          'I set my notebook beside',
          'the cup. The shopkeeper',
          'brought a second saucer',
          'for the wet end of my pen.'
        ],
        closing: ['Things to take home', '• Tea for the return trip', '• The name of the ferryman']
      }
    ];

    function pageMaterial(entry) {
      const ink = getCSSColor('bg');
      return paintedSurface(renderer, 720, 960, pageColor, ctx => {
        lettering(ctx, entry.folio, 64, 99, '600 25px ' + sans, coverColor);
        ctx.fillRect(64, 130, 84, 3);
        lettering(ctx, entry.title, 64, 230, '64px ' + serif, ink);
        entry.lines.forEach((line, i) => lettering(ctx, line, 64, 326 + i * 58, '41px ' + serif, ink));
        entry.closing.forEach((line, i) => lettering(ctx, line, 64, 703 + i * 54, 'italic 38px ' + serif, coverColor));
      });
    }

    // u runs from the gutter to the fore edge, v from head to tail.
    function pagePoint(side, u, v, offset = 0) {
      const x = side * (0.025 + 1.67 * u);
      const y = 0.30 + 0.31 * Math.sin(Math.PI * u * 0.92) + 0.08 * u * v * v;
      const z = v * (1.14 + 0.06 * u);
      return new T.Vector3(x, y + offset, z);
    }

    function addSurface(material, columns, rows, pointAt, mirror = false) {
      const positions = [];
      const uv = [];
      const indices = [];
      for (let row = 0; row <= rows; row++) {
        for (let column = 0; column <= columns; column++) {
          const point = pointAt(column / columns, row / rows);
          positions.push(point.x, point.y, point.z);
          if (material.map) uv.push(mirror ? 1 - column / columns : column / columns, 1 - row / rows);
          if (row === rows || column === columns) continue;
          const i = row * (columns + 1) + column;
          indices.push(i, i + columns + 1, i + 1, i + 1, i + columns + 1, i + columns + 2);
        }
      }
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      if (material.map) geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      solid.add(new T.Mesh(geometry, material));
    }

    const edgeSegments = [];
    function trace(segments, start, end, pointAt) {
      const steps = 20;
      let previous = pointAt(start);
      for (let i = 1; i <= steps; i++) {
        const next = pointAt(T.MathUtils.lerp(start, end, i / steps));
        segments.push(previous, next);
        previous = next;
      }
    }

    const pages = journal.map(pageMaterial);
    for (const side of [-1, 1]) {
      addSurface(pages[side === -1 ? 0 : 1], 24, 12, (u, v) => pagePoint(side, u, 2 * v - 1), side === -1);
      addSurface(leather, 24, 12, (u, v) => pagePoint(side, 1.038 * u, (2 * v - 1) * 1.052, -0.234));
      addSurface(leather, 24, 12, (u, v) => pagePoint(side, 1.038 * u, (2 * v - 1) * 1.052, -0.307));
      addSurface(seam, 2, 30, (u, v) => pagePoint(side, 0.036 + u * 0.014, (2 * v - 1) * 1.034, -0.231));

      for (const end of [-1, 1]) {
        addSurface(leafEdges, 24, 1, (u, depth) => pagePoint(side, u, end, -0.23 * depth));
        addSurface(leather, 24, 4, (u, depth) => pagePoint(side, 1.038 * u,
          end * (1.052 + 0.010 * Math.sin(Math.PI * depth)), -0.234 - 0.073 * depth));
        for (let leaf = 1; leaf <= 10; leaf++) {
          trace(edgeSegments, 0.02, 1, u => pagePoint(side, u, end * 1.001, -0.0204 * leaf));
        }
      }
      addSurface(leafEdges, 12, 1, (v, depth) => pagePoint(side, 1, 2 * v - 1, -0.23 * depth));
      addSurface(leather, 12, 4, (v, depth) => pagePoint(side, 1.038 + 0.008 * Math.sin(Math.PI * depth),
        (2 * v - 1) * 1.052, -0.234 - 0.073 * depth));
      for (let leaf = 1; leaf <= 10; leaf++) {
        trace(edgeSegments, -1, 1, v => pagePoint(side, 1.001, v, -0.0204 * leaf));
      }
    }

    const spine = new T.Mesh(new T.CylinderGeometry(0.106, 0.106, 2.40, 32), leather);
    spine.rotation.x = Math.PI / 2;
    spine.position.y = 0.15;
    solid.add(spine);
    for (const z of [-1.12, 1.12]) {
      const band = new T.Mesh(new T.CylinderGeometry(0.111, 0.111, 0.027, 24), seam);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 0.15, z);
      solid.add(band);
    }
    solid.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(edgeSegments), gilding));
  }

  function sampleParticles(solid, particleCount, accent) {
    // Read colors and positions from the same surfaces used for the solid exhibit.
    const rnd = T.MathUtils.seededRandom;
    rnd(2024);
    const faces = [];
    const triangle = new T.Triangle();
    const normal = new T.Vector3();
    const point = new T.Vector3();
    const tint = new T.Color();
    let area = 0;
    for (const mesh of solid.children) {
      if (!mesh.isMesh) continue;
      mesh.updateMatrix();
      const indices = mesh.geometry.index;
      const vertices = mesh.geometry.getAttribute('position');
      const uv = mesh.geometry.getAttribute('uv');
      const image = mesh.material.map?.image;
      const pixels = image?.getContext('2d').getImageData(0, 0, image.width, image.height).data;
      const surface = { mesh, vertices, uv, image, pixels };
      for (let i = 0; i < (indices?.count ?? vertices.count); i += 3) {
        const a = indices ? indices.getX(i) : i;
        const b = indices ? indices.getX(i + 1) : i + 1;
        const c = indices ? indices.getX(i + 2) : i + 2;
        triangle.setFromAttributeAndIndices(vertices, a, b, c);
        const faceArea = triangle.getArea();
        if (faceArea === 0) continue;
        area += faceArea;
        const light = 0.73 + 0.27 * Math.abs(triangle.getNormal(normal).transformDirection(mesh.matrix).y);
        faces.push({ surface, a, b, c, area, light });
      }
    }

    const positions = [], tints = [], seeds = [];
    let faceIndex = 0;
    for (let i = 0; i < particleCount; i++) {
      const sample = area * (i + rnd()) / particleCount;
      while (faces[faceIndex].area <= sample) faceIndex++;
      const { surface, a, b, c, light } = faces[faceIndex];
      const { mesh, vertices, uv, image, pixels } = surface;
      const radius = Math.sqrt(rnd());
      const weightA = 1 - radius;
      const weightB = radius * rnd();
      const weightC = radius - weightB;
      triangle.setFromAttributeAndIndices(vertices, a, b, c);
      point.copy(triangle.a).multiplyScalar(weightA)
        .addScaledVector(triangle.b, weightB)
        .addScaledVector(triangle.c, weightC)
        .applyMatrix4(mesh.matrix);
      tint.copy(mesh.material.color);
      if (pixels) {
        const u = uv.getX(a) * weightA + uv.getX(b) * weightB + uv.getX(c) * weightC;
        const v = uv.getY(a) * weightA + uv.getY(b) * weightB + uv.getY(c) * weightC;
        const x = Math.round(u * (image.width - 1));
        const y = Math.round((1 - v) * (image.height - 1));
        const offset = (y * image.width + x) * 4;
        tint.setRGB(pixels[offset] / 255, pixels[offset + 1] / 255, pixels[offset + 2] / 255, T.SRGBColorSpace);
      }
      const luminance = tint.r * 0.2126 + tint.g * 0.7152 + tint.b * 0.0722;
      tint.lerp(accent, 0.19 * (1 - luminance)).multiplyScalar(light * (0.67 + rnd() * 0.42));
      positions.push(point.x, point.y, point.z);
      tints.push(tint.r, tint.g, tint.b);
      seeds.push(rnd(), rnd(), rnd());
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('tint', new T.Float32BufferAttribute(tints, 3));
    geometry.setAttribute('seed', new T.Float32BufferAttribute(seeds, 3));

    return geometry;
  }

  function studioLights(scene, accent) {
    scene.environment = studioEnvironment ??= reflectionPanel();
    const white = getCSSColor('ink');
    scene.add(new T.HemisphereLight(white, getCSSColor('graphite'), 1.0));
    const key = new T.DirectionalLight(getCSSColor('vellum'), 1.75);
    key.position.set(-3.5, 5, 2);
    scene.add(key);
    const rim = new T.DirectionalLight(white.clone().lerp(accent, 0.36), 1.15);
    rim.position.set(2.5, 3.5, -4);
    scene.add(rim);
  }

  return { exhibits, getCSSColor, studioLights, sampleParticles };
}
