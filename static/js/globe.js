/* ============================================================================
   Bhasha-Setu AI — Real Interactive 3D Globe & Ambient Ocean Field (globe.js)
   Built with Three.js (r128):
   - Dotted landmass globe with India highlighted & glowing hub beacons
   - Custom GLSL Fresnel atmosphere glow shader
   - Animated 3D translation arcs with traveling light pulses
   - Orbiting 3D floating language symbols (CanvasTexture sprites)
   - Deep-ocean multi-layer star & particle field
   - Drag-to-orbit inertia + hover raycasting tooltips on hub nodes
   ============================================================================ */

(function (global) {
  function latLngToVec3(lat, lng, radius) {
    const phi = ((90 - lat) * Math.PI) / 180;
    const theta = ((lng + 180) * Math.PI) / 180;
    return new THREE.Vector3(
      -radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.sin(theta)
    );
  }

  // Approximate continent bounding polygons for recognizable dotted globe
  const CONTINENT_BOXES = [
    // North America
    { lat: [18, 68], lng: [-160, -65], density: 0.72 },
    { lat: [8, 22], lng: [-105, -78], density: 0.45 },
    // Greenland
    { lat: [60, 81], lng: [-55, -18], density: 0.6 },
    // South America
    { lat: [-52, 11], lng: [-80, -36], density: 0.68 },
    // Europe
    { lat: [36, 70], lng: [-10, 42], density: 0.75 },
    // Africa
    { lat: [-34, 34], lng: [-17, 50], density: 0.78 },
    // Middle East & Asia
    { lat: [14, 72], lng: [38, 145], density: 0.8 },
    // India (denser highlight)
    { lat: [8, 34], lng: [69, 90], density: 1.0, isIndia: true },
    // Southeast Asia & Japan
    { lat: [-8, 20], lng: [96, 128], density: 0.5 },
    { lat: [31, 44], lng: [129, 145], density: 0.75 },
    // Australia
    { lat: [-39, -12], lng: [114, 152], density: 0.72 },
  ];

  function createSymbolTexture(symbol, colorHex) {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    // Soft glass orb backing
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2 - 4);
    grad.addColorStop(0, "rgba(11, 18, 40, 0.88)");
    grad.addColorStop(0.62, "rgba(11, 18, 40, 0.55)");
    grad.addColorStop(1, "rgba(0, 229, 255, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2);
    ctx.fill();

    // Subtle luminous ring
    ctx.strokeStyle = colorHex;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 42, 0, Math.PI * 2);
    ctx.stroke();

    // Glyph
    ctx.globalAlpha = 1;
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#F5F7FF";
    ctx.font = '700 44px "Noto Sans Devanagari", "Noto Sans Telugu", "Noto Sans Tamil", "Space Grotesk", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(symbol, size / 2, size / 2 + 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  function createDotTexture() {
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,0.85)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  }

  // Deterministic pseudo-random helper for stable continent silhouette
  function hash2(a, b) {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function pointInApproxContinent(lat, lng) {
    for (let i = 0; i < CONTINENT_BOXES.length; i++) {
      const box = CONTINENT_BOXES[i];
      if (lat >= box.lat[0] && lat <= box.lat[1] && lng >= box.lng[0] && lng <= box.lng[1]) {
        const ny = (lat - box.lat[0]) / (box.lat[1] - box.lat[0]);
        const nx = (lng - box.lng[0]) / (box.lng[1] - box.lng[0]);
        // Organic edge sculpting
        const distCenter = Math.hypot((nx - 0.5) * 1.15, (ny - 0.5) * 1.15);
        const noise = hash2(Math.round(lat * 0.45), Math.round(lng * 0.45)) * 0.35;
        if (box.isIndia) {
          // Sculpt recognizable triangle peninsula
          const halfWidth = Math.max(0.08, ny * 0.62);
          if (Math.abs(nx - 0.5) <= halfWidth) return "india";
        } else if (distCenter < box.density * 0.72 + noise * 0.32) {
          return "land";
        }
      }
    }
    return null;
  }

  function initHeroGlobe(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return null;

    if (typeof THREE === "undefined") {
      container.innerHTML = `<div class="globe-fallback" aria-hidden="true"></div>`;
      return null;
    }

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      container.innerHTML = `<div class="globe-fallback" aria-hidden="true"></div>`;
      return null;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.1, 100);
    camera.position.set(0, 0.35, 8.2);

    // Lighting
    scene.add(new THREE.AmbientLight(0x4361ff, 0.6));
    const keyLight = new THREE.DirectionalLight(0x00e5ff, 1.3);
    keyLight.position.set(6, 5, 7);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x9b5cff, 1.1);
    rimLight.position.set(-6, -3, -4);
    scene.add(rimLight);

    // Master globe pivot (positioned on right side on desktop)
    const globePivot = new THREE.Group();
    const setGlobePlacement = () => {
      const w = container.clientWidth;
      if (w >= 1024) {
        globePivot.position.set(2.2, 0.08, 0);
        globePivot.scale.setScalar(0.95);
      } else if (w >= 680) {
        globePivot.position.set(0.7, -0.3, -1.2);
        globePivot.scale.setScalar(0.86);
      } else {
        globePivot.position.set(0, -0.3, -2.1);
        globePivot.scale.setScalar(0.76);
      }
    };
    setGlobePlacement();
    scene.add(globePivot);

    // Initial rotation facing India prominently toward camera
    globePivot.rotation.y = -3.05;
    globePivot.rotation.x = 0.28;

    const RADIUS = 2.25;
    const dotTex = createDotTexture();

    // 1. Deep Oceanic Core Sphere with subtle latitude glow
    const coreGeo = new THREE.SphereGeometry(RADIUS * 0.992, 64, 64);
    const coreMat = new THREE.ShaderMaterial({
      uniforms: {
        cTop: { value: new THREE.Color("#0B1B46") },
        cMid: { value: new THREE.Color("#07102A") },
        cRim: { value: new THREE.Color("#00E5FF") },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying vec3 vPos;
        void main() {
          vPos = position;
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 cTop;
        uniform vec3 cMid;
        uniform vec3 cRim;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying vec3 vPos;
        void main() {
          float fres = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPos)), 0.0), 3.0);
          vec3 base = mix(cMid, cTop, smoothstep(-2.0, 2.2, vPos.y));
          vec3 col = base + cRim * fres * 0.42;
          gl_FragColor = vec4(col, 0.94);
        }
      `,
      transparent: true,
    });
    globePivot.add(new THREE.Mesh(coreGeo, coreMat));

    // 2. Subtle Longitude / Latitude Wireframe
    const wireGeo = new THREE.SphereGeometry(RADIUS * 1.003, 28, 18);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x4361ff,
      wireframe: true,
      transparent: true,
      opacity: 0.085,
    });
    globePivot.add(new THREE.Mesh(wireGeo, wireMat));

    // 3. Outer Fresnel Atmosphere Halo
    const atmoGeo = new THREE.SphereGeometry(RADIUS * 1.19, 64, 64);
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color("#00E5FF") },
        violetColor: { value: new THREE.Color("#9B5CFF") },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        uniform vec3 violetColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float rim = pow(0.68 - dot(vNormal, vViewDir), 3.2);
          rim = clamp(rim, 0.0, 1.0);
          vec3 col = mix(glowColor, violetColor, clamp(vNormal.y * -0.5 + 0.5, 0.0, 1.0));
          gl_FragColor = vec4(col, rim * 0.65);
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    globePivot.add(new THREE.Mesh(atmoGeo, atmoMat));

    // 4. Dotted Landmasses (with India glowing cyan!)
    const landPositions = [];
    const landColors = [];
    const indiaPositions = [];
    const cLandA = new THREE.Color("#4361FF");
    const cLandB = new THREE.Color("#7B8FFF");

    const samples = 4200;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < samples; i++) {
      const y = 1 - (i / (samples - 1)) * 2;
      const lat = Math.asin(y) * (180 / Math.PI);
      const theta = goldenAngle * i;
      const lng = ((((theta * 180) / Math.PI) % 360) + 540) % 360 - 180;
      const hit = pointInApproxContinent(lat, lng);
      if (!hit) continue;

      const v = latLngToVec3(lat, lng, RADIUS * 1.012);
      if (hit === "india") {
        indiaPositions.push(v.x, v.y, v.z);
      } else {
        landPositions.push(v.x, v.y, v.z);
        const mix = cLandA.clone().lerp(cLandB, hash2(i, 7));
        landColors.push(mix.r, mix.g, mix.b);
      }
    }

    const landGeo = new THREE.BufferGeometry();
    landGeo.setAttribute("position", new THREE.Float32BufferAttribute(landPositions, 3));
    landGeo.setAttribute("color", new THREE.Float32BufferAttribute(landColors, 3));
    globePivot.add(
      new THREE.Points(
        landGeo,
        new THREE.PointsMaterial({
          size: 0.055,
          map: dotTex,
          vertexColors: true,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );

    const indiaGeo = new THREE.BufferGeometry();
    indiaGeo.setAttribute("position", new THREE.Float32BufferAttribute(indiaPositions, 3));
    globePivot.add(
      new THREE.Points(
        indiaGeo,
        new THREE.PointsMaterial({
          size: 0.082,
          map: dotTex,
          color: 0x00e5ff,
          transparent: true,
          opacity: 1,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );

    // 5. Tilted Orbital Rings
    const ringMat1 = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide });
    const ring1 = new THREE.Mesh(new THREE.RingGeometry(RADIUS * 1.32, RADIUS * 1.335, 96), ringMat1);
    ring1.rotation.x = Math.PI * 0.42;
    ring1.rotation.y = 0.25;
    globePivot.add(ring1);

    const ringMat2 = new THREE.MeshBasicMaterial({ color: 0x9b5cff, transparent: true, opacity: 0.13, side: THREE.DoubleSide });
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(RADIUS * 1.48, RADIUS * 1.49, 96), ringMat2);
    ring2.rotation.x = Math.PI * 0.56;
    ring2.rotation.y = -0.36;
    globePivot.add(ring2);

    // 6. Language Hub Nodes + Interactive Raycast Targets
    const hubs = [
      { name: "Hyderabad", lang: "Telugu · తెలుగు", lat: 17.38, lng: 78.48, color: 0x00e5ff, primary: true },
      { name: "New Delhi", lang: "Hindi · हिन्दी", lat: 28.61, lng: 77.21, color: 0x00e5ff, primary: true },
      { name: "Chennai", lang: "Tamil · தமிழ்", lat: 13.08, lng: 80.27, color: 0x00e5ff },
      { name: "Kolkata", lang: "Bengali · বাংলা", lat: 22.57, lng: 88.36, color: 0x4361ff },
      { name: "Bengaluru", lang: "Kannada · ಕನ್ನಡ", lat: 12.97, lng: 77.59, color: 0x4361ff },
      { name: "Mumbai", lang: "Marathi · मराठी", lat: 19.08, lng: 72.88, color: 0x9b5cff },
      { name: "London", lang: "English Bridge", lat: 51.51, lng: -0.13, color: 0x9b5cff },
      { name: "Dubai", lang: "Arabic · العربية", lat: 25.2, lng: 55.27, color: 0x4361ff },
      { name: "Singapore", lang: "Multilingual Hub", lat: 1.35, lng: 103.82, color: 0x00e5ff },
      { name: "Tokyo", lang: "Japanese · 日本語", lat: 35.68, lng: 139.65, color: 0x9b5cff },
      { name: "New York", lang: "Global Classroom", lat: 40.71, lng: -74.0, color: 0x4361ff },
      { name: "Sydney", lang: "APAC Node", lat: -33.86, lng: 151.21, color: 0x00e5ff },
    ];

    const hubMeshes = [];
    const pulseRings = [];
    hubs.forEach((hub) => {
      const pos = latLngToVec3(hub.lat, hub.lng, RADIUS * 1.028);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(hub.primary ? 0.058 : 0.042, 16, 16),
        new THREE.MeshBasicMaterial({ color: hub.color })
      );
      beacon.position.copy(pos);
      beacon.userData = hub;
      globePivot.add(beacon);
      hubMeshes.push(beacon);

      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.06, 0.095, 24),
        new THREE.MeshBasicMaterial({ color: hub.color, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
      );
      halo.position.copy(pos);
      halo.lookAt(new THREE.Vector3(0, 0, 0));
      globePivot.add(halo);
      pulseRings.push({ mesh: halo, offset: Math.random() * Math.PI * 2 });
    });

    // 7. Animated Glowing Translation Arcs + Traveling Light Pulses
    const arcPairs = [
      [0, 1], [0, 2], [0, 3], [0, 6], [0, 7], [0, 8],
      [1, 9], [1, 10], [5, 6], [8, 11], [3, 9], [4, 7],
    ];
    const arcPulses = [];
    arcPairs.forEach(([aIdx, bIdx], idx) => {
      const start = latLngToVec3(hubs[aIdx].lat, hubs[aIdx].lng, RADIUS * 1.025);
      const end = latLngToVec3(hubs[bIdx].lat, hubs[bIdx].lng, RADIUS * 1.025);
      const dist = start.distanceTo(end);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      mid.normalize().multiplyScalar(RADIUS + dist * 0.34);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const points = curve.getPoints(56);
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      const color = idx % 3 === 0 ? 0x00e5ff : idx % 3 === 1 ? 0x4361ff : 0x9b5cff;
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.38 }));
      globePivot.add(line);

      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      globePivot.add(pulse);
      arcPulses.push({ curve, mesh: pulse, t: Math.random(), speed: 0.0028 + Math.random() * 0.0032 });
    });

    // 8. 3D Floating Language Symbols Orbiting Globe
    const symbols = [
      { glyph: "अ", color: "#00E5FF", r: 3.15, tilt: 0.25, speed: 0.14 },
      { glyph: "తె", color: "#00E5FF", r: 3.05, tilt: -0.35, speed: -0.12 },
      { glyph: "த", color: "#9B5CFF", r: 3.35, tilt: 0.45, speed: 0.11 },
      { glyph: "বা", color: "#4361FF", r: 3.25, tilt: -0.18, speed: 0.15 },
      { glyph: "ಕ", color: "#00E5FF", r: 3.4, tilt: 0.12, speed: -0.1 },
      { glyph: "മ", color: "#9B5CFF", r: 3.1, tilt: -0.5, speed: 0.13 },
      { glyph: "ગ", color: "#4361FF", r: 3.32, tilt: 0.32, speed: -0.14 },
      { glyph: "A", color: "#00E5FF", r: 3.28, tilt: -0.28, speed: 0.1 },
      { glyph: "文", color: "#9B5CFF", r: 3.48, tilt: 0.38, speed: -0.09 },
      { glyph: "ع", color: "#4361FF", r: 3.18, tilt: 0.08, speed: 0.16 },
    ];

    const orbitSymbols = [];
    symbols.forEach((s, i) => {
      const spriteMat = new THREE.SpriteMaterial({
        map: createSymbolTexture(s.glyph, s.color),
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.set(0.58, 0.58, 1);
      globePivot.add(sprite);
      orbitSymbols.push({
        sprite,
        angle: (i / symbols.length) * Math.PI * 2,
        radius: s.r,
        tilt: s.tilt,
        speed: s.speed,
        phase: i * 1.1,
      });
    });

    // 9. Deep Ocean Background Star & Particle Field
    const starCount = 720;
    const starPos = new Float32Array(starCount * 3);
    const starCols = new Float32Array(starCount * 3);
    const palette = [new THREE.Color("#00E5FF"), new THREE.Color("#4361FF"), new THREE.Color("#9B5CFF"), new THREE.Color("#F5F7FF")];
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 26;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 16;
      starPos[i * 3 + 2] = -2 - Math.random() * 14;
      const c = palette[Math.floor(Math.random() * palette.length)];
      starCols[i * 3] = c.r;
      starCols[i * 3 + 1] = c.g;
      starCols[i * 3 + 2] = c.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute("color", new THREE.BufferAttribute(starCols, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        size: 0.065,
        map: dotTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    scene.add(stars);

    // 10. Interactive Drag-to-Orbit + Inertia + Raycast Tooltip
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let velX = 0;
    let velY = 0;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-99, -99);
    const tooltip = document.getElementById("globeTooltip");

    const canvas = renderer.domElement;
    canvas.addEventListener("pointerdown", (e) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    });
    window.addEventListener("pointerup", () => { isDragging = false; });
    window.addEventListener("pointermove", (e) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (isDragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        velY = dx * 0.0048;
        velX = dy * 0.0038;
        globePivot.rotation.y += velY;
        globePivot.rotation.x = Math.max(-0.85, Math.min(0.85, globePivot.rotation.x + velX));
        prevX = e.clientX;
        prevY = e.clientY;
      }

      if (tooltip && !isDragging) {
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(hubMeshes);
        if (hits.length > 0) {
          const data = hits[0].object.userData;
          tooltip.innerHTML = "";
          const name = document.createElement("strong");
          name.textContent = data.name;
          const lang = document.createElement("span");
          lang.textContent = data.lang;
          tooltip.appendChild(name);
          tooltip.appendChild(lang);
          tooltip.style.left = `${e.clientX}px`;
          tooltip.style.top = `${e.clientY}px`;
          tooltip.classList.add("is-visible");
        } else {
          tooltip.classList.remove("is-visible");
        }
      }
    });

    // Resize handling
    const handleResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      setGlobePlacement();
    };
    window.addEventListener("resize", handleResize);

    // Animation loop
    const clock = new THREE.Clock();
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = null;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      if (!isDragging) {
        if (!reduceMotion) globePivot.rotation.y += 0.0018;
        velX *= 0.92;
        velY *= 0.92;
        globePivot.rotation.y += velY;
        globePivot.rotation.x = Math.max(-0.85, Math.min(0.85, globePivot.rotation.x + velX));
      }

      // Pulse hub rings
      pulseRings.forEach(({ mesh, offset }) => {
        const s = 1 + ((t * 1.4 + offset) % 1.8) * 0.9;
        mesh.scale.set(s, s, 1);
        mesh.material.opacity = Math.max(0, 0.72 - ((t * 1.4 + offset) % 1.8) * 0.42);
      });

      // Move arc light pulses
      if (!reduceMotion) {
        arcPulses.forEach((p) => {
          p.t = (p.t + p.speed) % 1;
          const pt = p.curve.getPoint(p.t);
          p.mesh.position.copy(pt);
        });
      }

      // Orbit language glyphs
      orbitSymbols.forEach((item) => {
        const ang = item.angle + (reduceMotion ? 0 : t * item.speed);
        const x = Math.cos(ang) * item.radius;
        const z = Math.sin(ang) * item.radius;
        const y = Math.sin(ang + item.phase) * item.radius * item.tilt + Math.sin(t * 1.2 + item.phase) * 0.12;
        item.sprite.position.set(x, y, z);
        const depthFade = 0.55 + (z + item.radius) / (item.radius * 2) * 0.45;
        item.sprite.material.opacity = Math.min(0.95, Math.max(0.32, depthFade));
      });

      // Gentle star drift
      if (!reduceMotion) {
        stars.rotation.y = t * 0.01;
        stars.rotation.x = Math.sin(t * 0.04) * 0.03;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      renderer.dispose();
    };
  }

  /* Lightweight Three.js ambient particle ocean for Auth & Dashboard pages */
  function initAmbientOcean(containerId) {
    const container = document.getElementById(containerId);
    if (!container || typeof THREE === "undefined") return null;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
    } catch {
      return null;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 60);
    camera.position.z = 12;

    const count = 260;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const palette = [new THREE.Color("#00E5FF"), new THREE.Color("#4361FF"), new THREE.Color("#9B5CFF")];
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 28;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 18;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 10;
      const c = palette[i % palette.length];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.11,
        map: createDotTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    scene.add(points);

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener("resize", onResize);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clock = new THREE.Clock();
    const loop = () => {
      requestAnimationFrame(loop);
      if (!reduceMotion) {
        const t = clock.getElapsedTime();
        points.rotation.y = t * 0.02;
        points.rotation.x = Math.sin(t * 0.08) * 0.04;
      }
      renderer.render(scene, camera);
    };
    loop();
    return null;
  }

  global.BhashaSetuGlobe = { initHeroGlobe, initAmbientOcean };
})(window);
