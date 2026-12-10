    import * as THREE from 'three';
    import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
    import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
    import { Simulator } from '../engine/system/simulator';
    import { FAULTS } from '../engine/data/faults';
    import { toEngineWires, pluggedAppliances, isPlugSide, OUTLETS, PLUGS, studDomain, autoProbe, STUD_CONDUCTORS } from './bridge';

    // The circuit engine decides every electrical outcome in this scene.
    const sim = new Simulator();
    sim.pack.state.soc = 0.72;
    window.sim = sim;

    // =========================================================================
    // 1. STATE & GUIDED REFERENCE WIRING PLAN (the engine allows any wiring)
    // =========================================================================
    const REQUIRED_CONNECTIONS = [
      // Phase 1: 51.2V Battery DC Bank -> 125A Breaker & Busbar -> Deye SUN-5K
      { a: 'bat_neg', b: 'bus_in', polarity: 'neg', role: 'dc_bat_neg', phase: 'Phase 1: 51.2V Battery DC First', title: 'Connect Battery (-) to 250A Copper Busbar', reason: 'Provides a solid common negative return between the 5.12kWh LiFePO4 battery and Deye inverter.' },
      { a: 'bus_out', b: 'inv_bat_neg', polarity: 'neg', role: 'dc_inv_neg', phase: 'Phase 1: 51.2V Battery DC First', title: 'Connect Busbar Out to Deye BAT (-)', reason: 'Completes the heavy-gauge battery negative circuit into the Deye SUN-5K terminal block.' },
      { a: 'bat_pos', b: 'dc_brk_bot', polarity: 'pos', role: 'dc_bat_pos', phase: 'Phase 1: 51.2V Battery DC First', title: 'Connect Battery (+) to 125A DC Breaker Bottom', reason: 'Routes positive battery power through a 125A overcurrent and isolation breaker.' },
      { a: 'dc_brk_top', b: 'inv_bat_pos', polarity: 'pos', role: 'dc_inv_pos', phase: 'Phase 1: 51.2V Battery DC First', title: 'Connect 125A DC Breaker Top to Deye BAT (+)', reason: 'Always connect the 51.2V battery to the Deye hybrid inverter first before solar PV.' },
      { a: 'bat_bms', b: 'inv_bms', polarity: 'com', role: 'bms_com', phase: 'Phase 1: 51.2V Battery DC First', title: 'Connect LiFePO4 RJ45 BMS Cable to Deye CAN/RS485', reason: 'Enables closed-loop lithium BMS telemetry (SoC, cell temperature, and charge current limits).' },

      // Phase 2: Carport Solar PV -> 2P 32A DC MCB -> Parallel 600V DC SPD -> Deye PV1
      { a: 'comb_p', b: 'pv_brk_in_p', polarity: 'pos', role: 'pv_in_p', phase: 'Phase 2: Carport PV & 600V DC SPD', title: 'Route Carport Combiner (+) to 2P 32A PV MCB Top (+)', reason: 'Brings combined solar array positive voltage through underground conduit into the indoor PV breaker.' },
      { a: 'comb_n', b: 'pv_brk_in_n', polarity: 'neg', role: 'pv_in_n', phase: 'Phase 2: Carport PV & 600V DC SPD', title: 'Route Carport Combiner (-) to 2P 32A PV MCB Top (-)', reason: 'Brings combined solar array negative return into the 2-pole 600V DC breaker.' },
      { a: 'pv_brk_out_p', b: 'inv_pv_p', polarity: 'pos', role: 'pv_mppt_p', phase: 'Phase 2: Carport PV & 600V DC SPD', title: 'Connect 2P PV MCB Bottom (+) to Deye PV1 (+)', reason: 'Feeds protected DC solar array power into the Deye SUN-5K MPPT 1 input.' },
      { a: 'pv_brk_out_n', b: 'inv_pv_n', polarity: 'neg', role: 'pv_mppt_n', phase: 'Phase 2: Carport PV & 600V DC SPD', title: 'Connect 2P PV MCB Bottom (-) to Deye PV1 (-)', reason: 'Completes the MPPT 1 solar input circuit.' },
      { a: 'pv_brk_out_p', b: 'pv_spd_p', polarity: 'pos', role: 'pv_spd_p', phase: 'Phase 2: Carport PV & 600V DC SPD', title: 'Parallel-Tap PV MCB (+) to 600V DC SPD (+)', reason: 'IEC parallel shunt connection clamps lightning surges right after the DC isolator.' },
      { a: 'pv_brk_out_n', b: 'pv_spd_n', polarity: 'neg', role: 'pv_spd_n', phase: 'Phase 2: Carport PV & 600V DC SPD', title: 'Parallel-Tap PV MCB (-) to 600V DC SPD (-)', reason: 'Protects both positive and negative PV conductors against transient overvoltages.' },
      { a: 'pv_spd_pe', b: 'pe_bar_l', polarity: 'pe', role: 'pv_spd_pe', phase: 'Phase 2: Carport PV & 600V DC SPD', title: 'Earth 600V DC SPD (PE) to Main Earth Busbar', reason: 'Diverts clamped surge energy safely to earth ground.' },

      // Phase 3: Utility Grid -> 2P 20A AC MCB -> Parallel 275V AC SPD -> Deye GRID & ATS
      { a: 'grid_brk_out_l', b: 'inv_grid_l', polarity: 'ac_l', role: 'grid_inv_l', phase: 'Phase 3: Utility Grid & 275V AC SPD', title: 'Connect 2P 20A Grid MCB (L) to Deye GRID IN', reason: 'Supplies utility mains power to the Deye hybrid inverter for grid charging and bypass.' },
      { a: 'grid_brk_out_l', b: 'ac_spd_l', polarity: 'ac_l', role: 'ac_spd_l', phase: 'Phase 3: Utility Grid & 275V AC SPD', title: 'Parallel-Tap Grid MCB (L) to 275V AC SPD (L)', reason: 'Shunts utility grid voltage spikes across the Type 2 AC surge protector.' },
      { a: 'grid_brk_out_n', b: 'ac_spd_n', polarity: 'ac_n', role: 'ac_spd_n', phase: 'Phase 3: Utility Grid & 275V AC SPD', title: 'Parallel-Tap Grid MCB (N) to 275V AC SPD (N)', reason: 'Provides full Line-to-Neutral and Neutral-to-Earth AC surge clamping.' },
      { a: 'inv_pe', b: 'pe_bar_l', polarity: 'pe', role: 'inv_pe', phase: 'Phase 3: Utility Grid & 275V AC SPD', title: 'Earth the Deye Chassis (PE) to Main Earth Busbar', reason: 'Bonds the inverter case so an internal fault cannot leave it live (IEC 60364-5-54).' },
      { a: 'ac_spd_pe', b: 'pe_bar_r', polarity: 'pe', role: 'ac_spd_pe', phase: 'Phase 3: Utility Grid & 275V AC SPD', title: 'Earth 275V AC SPD (PE) to Main Earth Busbar', reason: 'Bonds the AC surge arrestor directly to the main protective earth bar.' },
      { a: 'grid_brk_out_l', b: 'ats_grid_in', polarity: 'ac_l', role: 'ats_grid', phase: 'Phase 3: Utility Grid & 275V AC SPD', title: 'Feed 2P Grid MCB (L) to 63A ATS Grid Input', reason: 'Provides direct utility mains input to the 63A Automatic Transfer Switch.' },

      // Phase 4: Deye Backup Load -> 63A ATS -> Estate Household Appliances
      { a: 'inv_load_l', b: 'ats_inv_in', polarity: 'ac_inv', role: 'ats_inv', phase: 'Phase 4: 63A ATS & Household Loads', title: 'Connect Deye LOAD Out to 63A ATS Inverter Input', reason: 'Routes pure sine wave 230V AC inverter output into the automatic changeover.' },
      { a: 'ats_load_out', b: 'strip_in', polarity: 'ac_out', role: 'strip_feed', phase: 'Phase 4: 63A ATS & Household Loads', title: 'Connect 63A ATS Load Output to Living Room Strip', reason: 'Delivers seamless backed-up 230V AC power to the Living & Kitchen distribution strip.' },
      { a: 'strip_1', b: 'lamp_in', polarity: 'ac_out', role: 'load_lamp', phase: 'Phase 4: 63A ATS & Household Loads', title: 'Plug Strip Outlet 1 into 40W Cage Work Lamp', reason: 'Energizes the Living & Kitchen ambient task lamp.' },
      { a: 'strip_2', b: 'fan_in', polarity: 'ac_out', role: 'load_fan', phase: 'Phase 4: 63A ATS & Household Loads', title: 'Plug Strip Outlet 2 into 65W Standing Pedestal Fan', reason: 'Connects the 16-inch oscillating pedestal fan to 230V AC power.' },
      { a: 'strip_3', b: 'freezer_in', polarity: 'ac_out', role: 'load_freezer', phase: 'Phase 4: 63A ATS & Household Loads', title: 'Plug Strip Outlet 3 into 180W Chest Deep Freezer', reason: 'Powers the compressor chest freezer in the Living & Kitchen area.' }
    ];

    const state = {
      mode: 'beginner',
      soundOn: true,
      sunIrradiance: 850,
      gridVoltage: 230,
      hybridMode: 'ZERO EXPORT', // engine work mode: ZERO EXPORT or SELLING FIRST
      gridSupplyOn: true,
      timeScale: 60,
      blackProbe: null, // engine conductor id, or null for auto
      pickingProbe: false,
      shownEvents: 0,
      snap: null,
      atsMode: 'AUTO',   // AUTO, INV, GRID
      deyeCoverOpen: false,
      deyeLcdPage: 0,
      freezerOpen: false,
      selectedTerminalId: null,
      hoveredObj: null,
      wires: [],
      arrayWires: [],
      switches: {
        dcBreaker: false,
        pvBreaker: false,
        pvRotary: true,
        deyePower: false,
        gridBreaker: false,
        lamp: true,
        fan: true,
        freezer: true
      },
      faults: {
        panel1Shaded: false,
        pvSpdBlown: false,
        acSpdBlown: false,
        deyeSurgeFault: false,
        mysteryFault: null // 'pvRotary', 'dcBreaker', 'gridBreaker', 'openArray'
      },
      elec: {
        pvPower: 0, pvVoltage: 0, pvCurrent: 0, topology: 'Open Circuit',
        battSoc: 72.0, battVoltage: 52.4, battCurrent: 0,
        loadWatts: 0, gridLive: false, atsSource: 'OFFLINE',
        freezerTempC: 18.0, bottlesRemaining: 8,
        arrayVoc: 0, pvUnderVolt: false, invLive: false, battLow: false
      }
    };

    // =========================================================================
    // 2. THREE.JS SCENE, PBR LIGHTING & ATMOSPHERIC ESTATE SKY
    // =========================================================================
    const container = document.getElementById('canvas-container');
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xcfe3f5, 0.0085);

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 220);
    camera.position.set(1.2, 5.2, 12.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxDistance = 42;
    controls.minDistance = 0.7;
    controls.maxPolarAngle = Math.PI * 0.68; // Allows upward look under carport canopy
    controls.target.set(0.0, 1.8, -1.2);
    controls.update();

    const CAMERA_PRESETS = {
      estate:  { pos: new THREE.Vector3(1.2, 5.2, 12.8),  target: new THREE.Vector3(0.0, 1.8, -1.2) },
      control: { pos: new THREE.Vector3(0.15, 2.25, 1.35), target: new THREE.Vector3(0.15, 2.1, -2.65) },
      deye:    { pos: new THREE.Vector3(0.05, 2.38, -0.75), target: new THREE.Vector3(0.05, 2.35, -2.55) },
      living:  { pos: new THREE.Vector3(4.3, 2.45, 2.35), target: new THREE.Vector3(4.3, 1.25, -1.8) },
      carport: { pos: new THREE.Vector3(-4.5, 3.6, 5.6),  target: new THREE.Vector3(-4.35, 1.8, -0.8) },
      canopy:  { pos: new THREE.Vector3(-4.35, 1.25, 1.35), target: new THREE.Vector3(-4.35, 2.55, -0.95) }
    };
    let camLerp = null;

    function flyToPreset(key) {
      const p = CAMERA_PRESETS[key];
      if (!p) return;
      camLerp = { pos: p.pos.clone(), target: p.target.clone() };
      document.querySelectorAll('.cam-btn').forEach(b => {
        const active = b.dataset.cam === key;
        b.className = active
          ? 'cam-btn px-2.5 py-1.5 rounded-xl bg-sky-500/25 text-sky-200 border border-sky-400/40 text-xs font-semibold whitespace-nowrap transition'
          : 'cam-btn px-2.5 py-1.5 rounded-xl text-slate-300 hover:bg-white/10 text-xs font-semibold whitespace-nowrap transition';
      });
    }

    // Sky Dome with Sun Corona
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 32; skyCanvas.height = 256;
    const skyCtx = skyCanvas.getContext('2d');
    const skyGrad = skyCtx.createLinearGradient(0, 0, 0, 256);
    skyGrad.addColorStop(0.0, '#1d63b8');
    skyGrad.addColorStop(0.42, '#60a5fa');
    skyGrad.addColorStop(0.54, '#dbeafe');
    skyGrad.addColorStop(0.60, '#93c5fd');
    skyGrad.addColorStop(1.0, '#475569');
    skyCtx.fillStyle = skyGrad;
    skyCtx.fillRect(0, 0, 32, 256);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(130, 32, 24),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false })
    );
    scene.add(skyDome);

    // Drifting Cumulus Clouds
    const clouds = [];
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.0 });
    for (let i = 0; i < 12; i++) {
      const cg = new THREE.Group();
      for (let p = 0; p < 4; p++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(1.4 + (p % 2) * 0.6, 12, 10), cloudMat);
        puff.position.set((p - 1.5) * 1.3, (p % 2) * 0.35, (p % 3 - 1) * 0.5);
        puff.scale.set(1.3, 0.65, 0.9);
        cg.add(puff);
      }
      cg.position.set(-45 + i * 8.5, 22 + (i % 3) * 3.5, -35 - (i % 4) * 10);
      scene.add(cg);
      clouds.push(cg);
    }

    // Studio & Sunlight Rig
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x4b5563, 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 2.3);
    sunLight.position.set(-14, 22, 16);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 65;
    sunLight.shadow.camera.left = -18;
    sunLight.shadow.camera.right = 18;
    sunLight.shadow.camera.top = 18;
    sunLight.shadow.camera.bottom = -18;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    const ctrlLight = new THREE.PointLight(0xf8fafc, 1.15, 9);
    ctrlLight.position.set(0.15, 3.1, -0.5);
    scene.add(ctrlLight);

    const livingLight = new THREE.PointLight(0xfef3c7, 1.15, 10);
    livingLight.position.set(4.4, 3.1, -0.5);
    scene.add(livingLight);

    const canopyWorkLight = new THREE.PointLight(0xe0f2fe, 1.25, 7);
    canopyWorkLight.position.set(-4.35, 1.65, -0.95);
    scene.add(canopyWorkLight);

    // =========================================================================
    // 3. PROCEDURAL TEXTURES & SHARED PBR MATERIALS
    // =========================================================================
    function createLabelTex(title, sub1 = '', sub2 = '', bg = '#0f172a', fg = '#f8fafc', accent = '#38bdf8') {
      const c = document.createElement('canvas');
      c.width = 360; c.height = 140;
      const ctx = c.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 360, 140);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, 352, 132);
      ctx.fillStyle = accent;
      ctx.font = '800 28px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, 180, 46);
      ctx.fillStyle = fg;
      ctx.font = '700 20px JetBrains Mono, monospace';
      if (sub1) ctx.fillText(sub1, 180, 84);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 17px JetBrains Mono, monospace';
      if (sub2) ctx.fillText(sub2, 180, 116);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }

    function createSolarTexture() {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 320;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#0a1938';
      ctx.fillRect(0, 0, 512, 320);
      const cols = 10, rows = 6;
      const cw = 512 / cols, ch = 320 / rows;
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          const g = ctx.createLinearGradient(col * cw, r * ch, (col + 1) * cw, (r + 1) * ch);
          g.addColorStop(0, '#0f285c');
          g.addColorStop(0.5, '#173c82');
          g.addColorStop(1, '#0c204a');
          ctx.fillStyle = g;
          ctx.fillRect(col * cw + 2, r * ch + 2, cw - 4, ch - 4);
          ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
          ctx.fillRect(col * cw + cw * 0.25, r * ch + 2, 1.5, ch - 4);
          ctx.fillRect(col * cw + cw * 0.75, r * ch + 2, 1.5, ch - 4);
        }
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }

    function createGrassTexture() {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#3f7d3a';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#488c42';
      ctx.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(15,40,15,0.08)';
        ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 4);
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(18, 18);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }

    function createPaverTexture() {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#64748b';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 4; x++) {
          const ox = (y % 2) * 32;
          ctx.fillStyle = (x + y) % 2 === 0 ? '#94a3b8' : '#7c8ba1';
          ctx.fillRect((x * 64 + ox) % 256 + 2, y * 32 + 2, 60, 28);
        }
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(6, 8);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }

    const matBirch = new THREE.MeshStandardMaterial({ color: 0xe6d3b3, roughness: 0.72, metalness: 0.04 });
    const matDarkSteel = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.65 });
    const matSteel = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.82 });
    const matEnamelWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.24, metalness: 0.14 });
    const matDarkSlate = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.36, metalness: 0.45 });
    const matCopper = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.25, metalness: 0.88 });
    const matBrass = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.85 });
    const matTrunking = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.15 });
    const matTire = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85, metalness: 0.05 });
    const matWallCream = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.82, metalness: 0.02 });
    const matFloorTile = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.38, metalness: 0.08 });

    // =========================================================================
    // 4. REAL-LIFE RESIDENTIAL ESTATE & MULTI-ROOM HOUSE ENVIRONMENT
    // =========================================================================
    // Manicured Estate Lawn & Distant Rolling Hills
    const lawn = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ map: createGrassTexture(), roughness: 0.92 })
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.receiveShadow = true;
    scene.add(lawn);

    for (let h = 0; h < 6; h++) {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(28 + (h % 3) * 8, 24, 14),
        new THREE.MeshStandardMaterial({ color: 0x4b8b46, roughness: 0.95 })
      );
      hill.scale.set(1.8, 0.32, 1.0);
      hill.position.set(-65 + h * 26, -1.5, -62 - (h % 2) * 10);
      scene.add(hill);
    }

    // Estate Asphalt Road, Sidewalk & Interlocking Cobblestone Driveway
    const street = new THREE.Mesh(
      new THREE.BoxGeometry(110, 0.06, 6.2),
      new THREE.MeshStandardMaterial({ color: 0x262b35, roughness: 0.88 })
    );
    street.position.set(0, 0.03, 13.5);
    street.receiveShadow = true;
    scene.add(street);

    for (let d = -48; d <= 48; d += 6) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.01, 0.16), matEnamelWhite);
      dash.position.set(d, 0.065, 13.5);
      scene.add(dash);
    }

    const driveway = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.07, 11.2),
      new THREE.MeshStandardMaterial({ map: createPaverTexture(), roughness: 0.78 })
    );
    driveway.position.set(-4.35, 0.035, 4.9);
    driveway.receiveShadow = true;
    scene.add(driveway);

    // Gated Estate Compound Perimeter Wall with Pillar Lanterns & NO. 14 Plaque
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe7e2d8, roughness: 0.82 });
    const wallCopingMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72 });

    function addCompoundWall(x, z, w, d, h = 1.65) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      m.position.set(x, h / 2, z);
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.1, d + 0.14), wallCopingMat);
      cap.position.set(x, h + 0.05, z);
      scene.add(cap);
    }

    addCompoundWall(-11.5, -5.5, 0.35, 29.0);
    addCompoundWall(11.5, -5.5, 0.35, 29.0);
    addCompoundWall(0, -19.8, 23.3, 0.35);
    addCompoundWall(-9.3, 9.0, 4.4, 0.35);
    addCompoundWall(4.8, 9.0, 13.4, 0.35);

    // Gate Pillars + Sliding Steel Driveway Gate
    [-7.0, -1.75].forEach((px, idx) => {
      addCompoundWall(px, 9.0, 0.58, 0.58, 2.05);
      const lantern = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.32, 0.28),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.75 })
      );
      lantern.position.set(px, 2.26, 9.0);
      scene.add(lantern);
      if (idx === 1) {
        const plaque = new THREE.Mesh(
          new THREE.PlaneGeometry(0.42, 0.22),
          new THREE.MeshBasicMaterial({ map: createLabelTex('NO. 14', 'SOLAR ESTATE', '', '#0f172a', '#f8fafc', '#38bdf8') })
        );
        plaque.position.set(px, 1.45, 9.31);
        scene.add(plaque);
      }
    });

    const gateFrame = new THREE.Mesh(new THREE.BoxGeometry(4.75, 1.55, 0.08), matDarkSteel);
    gateFrame.position.set(-4.35, 0.85, 9.0);
    gateFrame.castShadow = true;
    scene.add(gateFrame);

    // Landscaped Trees, Palms & Street Lights
    function addEstateTree(x, z, scale = 1.0) {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.scale.setScalar(scale);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.2, 10), new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 }));
      trunk.position.y = 1.1; trunk.castShadow = true;
      g.add(trunk);
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6f31, roughness: 0.85 });
      [[0, 2.8, 0, 1.45], [-0.7, 2.4, 0.4, 1.05], [0.75, 2.45, -0.3, 1.1]].forEach(([cx, cy, cz, r]) => {
        const cMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), leafMat);
        cMesh.position.set(cx, cy, cz); cMesh.castShadow = true;
        g.add(cMesh);
      });
      scene.add(g);
    }
    addEstateTree(-9.2, 5.2, 1.05);
    addEstateTree(9.2, 5.8, 1.15);
    addEstateTree(-9.6, -12.0, 1.25);
    addEstateTree(9.5, -13.5, 1.2);

    // Neighboring Two-Story Contemporary Estate Homes
    [-22, 22].forEach(nx => {
      const nh = new THREE.Group();
      nh.position.set(nx, 0, -4.5);
      const body = new THREE.Mesh(new THREE.BoxGeometry(9.5, 6.2, 8.5), wallMat);
      body.position.y = 3.1; body.castShadow = true;
      nh.add(body);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.35, 9.2), matDarkSlate);
      roof.position.y = 6.35;
      nh.add(roof);
      scene.add(nh);
    });

    // =========================================================================
    // 5. MULTI-ROOM RESIDENTIAL HOUSE (CONTROL ROOM + LIVING & KITCHEN + BEDROOM)
    // =========================================================================
    const houseSlab = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.22, 7.6), matFloorTile);
    houseSlab.position.set(2.8, 0.11, -3.6);
    houseSlab.receiveShadow = true;
    scene.add(houseSlab);

    // Rear Main Wall (z = -7.25) & Control/Living Equipment Wall (z = -2.85)
    const rearHouseWall = new THREE.Mesh(new THREE.BoxGeometry(11.2, 3.6, 0.24), matWallCream);
    rearHouseWall.position.set(2.8, 2.02, -7.25);
    rearHouseWall.castShadow = true; rearHouseWall.receiveShadow = true;
    scene.add(rearHouseWall);

    const equipWall = new THREE.Mesh(new THREE.BoxGeometry(10.8, 3.55, 0.22), matWallCream);
    equipWall.position.set(2.8, 1.98, -2.85);
    equipWall.castShadow = true; equipWall.receiveShadow = true;
    scene.add(equipWall);

    // Left Exterior Wall & Partition Walls (Cutaway Front for Clear Viewing)
    const leftHouseWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 7.4), matWallCream);
    leftHouseWall.position.set(-2.7, 2.02, -3.6);
    leftHouseWall.castShadow = true;
    scene.add(leftHouseWall);

    const dividerWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.55, 3.2), matWallCream);
    dividerWall.position.set(2.25, 1.98, -1.35);
    dividerWall.castShadow = true;
    scene.add(dividerWall);

    const rightHouseWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 7.4), matWallCream);
    rightHouseWall.position.set(8.3, 2.02, -3.6);
    rightHouseWall.castShadow = true;
    scene.add(rightHouseWall);

    // Terracotta-Trimmed Roof Overhang
    const houseRoof = new THREE.Mesh(
      new THREE.BoxGeometry(11.9, 0.28, 8.1),
      new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.72 })
    );
    houseRoof.position.set(2.8, 3.92, -3.6);
    houseRoof.castShadow = true;
    scene.add(houseRoof);

    // Baltic Birch Equipment Mounting Backboard in Control Room
    const backboard = new THREE.Mesh(new THREE.BoxGeometry(4.45, 2.45, 0.06), matBirch);
    backboard.position.set(0.05, 2.15, -2.71);
    backboard.receiveShadow = true;
    scene.add(backboard);

    // Open-Face Architectural Raceway Frame on Control Room Backboard
    function addRacewayRail(x1, y1, x2, y2, w = 0.09) {
      const dx = x2 - x1, dy = y2 - y1;
      const m = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(dx, dy) + w, w, 0.025), matTrunking);
      m.position.set((x1 + x2) / 2, (y1 + y2) / 2, -2.668);
      m.rotation.z = Math.atan2(dy, dx);
      scene.add(m);
    }
    addRacewayRail(-1.85, 3.18, 1.95, 3.18);
    addRacewayRail(-1.85, 1.72, 1.95, 1.72);
    addRacewayRail(-1.55, 0.92, -1.55, 3.18);
    addRacewayRail(1.65, 0.92, 1.65, 3.18);

    // =========================================================================
    // 6. TERMINAL REGISTRY & INTERACTION HELPERS
    // =========================================================================
    const terminals = {};
    const clickableObjects = [];
    const switchHandles = {};

    const POLARITY_COLORS = {
      pos: 0xef4444, neg: 0x1e293b, com: 0x06b6d4, pe: 0x22c55e,
      ac_l: 0xa855f7, ac_n: 0x3b82f6, ac_inv: 0xf59e0b, ac_out: 0x38bdf8
    };

    function registerTerminal({ id, label, rating, polarity, parent, localPos, scale = 1.0, component = '' }) {
      const tGrp = new THREE.Group();
      tGrp.position.copy(localPos);
      parent.add(tGrp);

      const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.024 * scale, 0.024 * scale, 0.04, 14), matBrass);
      stud.rotation.x = Math.PI / 2;
      tGrp.add(stud);

      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.032 * scale, 0.008 * scale, 8, 18),
        new THREE.MeshStandardMaterial({ color: POLARITY_COLORS[polarity] || 0x94a3b8, roughness: 0.35 })
      );
      collar.position.z = 0.015;
      tGrp.add(collar);

      const hitbox = new THREE.Mesh(
        new THREE.SphereGeometry(0.085 * scale, 12, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.userData = { type: 'terminal', id, label, rating, polarity, component };
      tGrp.add(hitbox);
      clickableObjects.push(hitbox);

      scene.updateMatrixWorld(true);
      const worldPos = new THREE.Vector3();
      tGrp.getWorldPosition(worldPos);

      terminals[id] = { id, label, rating, polarity, component, pos: worldPos, mesh: tGrp, hitbox };
      return terminals[id];
    }

    // Pulsing Guide Rings & Selection Ring
    const selectRing = new THREE.Mesh(
      new THREE.RingGeometry(0.055, 0.082, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    selectRing.visible = false;
    scene.add(selectRing);

    const pulseRingA = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.08, 24),
      new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    const pulseRingB = pulseRingA.clone();
    scene.add(pulseRingA, pulseRingB);

    // =========================================================================
    // 7. DEYE SUN-5K-SG03LP1-EU HYBRID INVERTER & STANDING 5.12kWh BATTERY
    // =========================================================================
    const deyeGroup = new THREE.Group();
    deyeGroup.position.set(0.05, 2.42, -2.66);
    scene.add(deyeGroup);

    // Die-Cast Charcoal Aluminum Heatsink Rear Body + 14 Cooling Fins
    const deyeHeatsink = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.04, 0.14), matDarkSlate);
    deyeHeatsink.position.z = 0.07;
    deyeHeatsink.castShadow = true;
    deyeGroup.add(deyeHeatsink);

    for (let f = -6; f <= 6; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.98, 0.05), matDarkSteel);
      fin.position.set(f * 0.052, 0.0, 0.015);
      deyeGroup.add(fin);
    }

    // Pearl-White Clearcoat Front Enclosure
    const deyeFrontMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc, roughness: 0.18, metalness: 0.08, clearcoat: 0.85, clearcoatRoughness: 0.12
    });
    const deyeBody = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.76, 0.18), deyeFrontMat);
    deyeBody.position.set(0, 0.14, 0.21);
    deyeBody.castShadow = true;
    deyeGroup.add(deyeBody);

    // Sculpted Shield Medallion + Deye Logo
    const deyeBrandPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.11),
      new THREE.MeshBasicMaterial({ map: createLabelTex('Deye', 'SUN-5K-SG03LP1-EU', '', '#0c4a6e', '#ffffff', '#38bdf8') })
    );
    deyeBrandPlate.position.set(0, 0.43, 0.302);
    deyeGroup.add(deyeBrandPlate);

    // 4 Status LEDs (DC, AC, Normal, Alarm)
    const deyeLedMats = [0x22c55e, 0x38bdf8, 0x10b981, 0xef4444].map(c =>
      new THREE.MeshStandardMaterial({ color: 0x334155, emissive: c, emissiveIntensity: 0 })
    );
    [-0.15, -0.05, 0.05, 0.15].forEach((lx, i) => {
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 10), deyeLedMats[i]);
      led.position.set(lx, 0.33, 0.302);
      deyeGroup.add(led);
    });

    // High-DPI Multi-Page Color Touch LCD
    const lcdCanvas = document.createElement('canvas');
    lcdCanvas.width = 480; lcdCanvas.height = 300;
    const lcdCtx = lcdCanvas.getContext('2d');
    const lcdTex = new THREE.CanvasTexture(lcdCanvas);
    lcdTex.colorSpace = THREE.SRGBColorSpace;

    const lcdBezel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.015), matDarkSlate);
    lcdBezel.position.set(0, 0.12, 0.30);
    deyeGroup.add(lcdBezel);

    const lcdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.27), new THREE.MeshBasicMaterial({ map: lcdTex }));
    lcdScreen.position.set(0, 0.12, 0.309);
    deyeGroup.add(lcdScreen);

    // Inverted-T Tactile Buttons below LCD
    [[-0.08, -0.08], [0, -0.06], [0, -0.10], [0.08, -0.08]].forEach(([bx, by]) => {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 12), matDarkSlate);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(bx, by, 0.304);
      deyeGroup.add(btn);
    });

    // Asymmetric Dual Underside Cooling Fans with Chrome Grille
    const deyeFanPivot = new THREE.Group();
    deyeFanPivot.position.set(-0.16, -0.525, 0.14);
    deyeGroup.add(deyeFanPivot);
    const fanRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.008, 8, 20), matSteel);
    fanRing.rotation.x = Math.PI / 2;
    deyeFanPivot.add(fanRing);
    for (let b = 0; b < 7; b++) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.006, 0.022), matDarkSteel);
      const a = (b / 7) * Math.PI * 2;
      bl.position.set(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04);
      bl.rotation.y = -a;
      deyeFanPivot.add(bl);
    }

    // Left Rotary DC PV Switch & Right Power Button + Blinking WiFi Logger Stick
    const rotaryPivot = new THREE.Group();
    rotaryPivot.position.set(-0.38, -0.12, 0.18);
    deyeGroup.add(rotaryPivot);
    const rotaryKnob = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.04), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3 }));
    rotaryPivot.add(rotaryKnob);
    const rotaryHit = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.14), new THREE.MeshBasicMaterial({ visible: false }));
    rotaryHit.position.copy(rotaryPivot.position);
    rotaryHit.userData = { type: 'switch', switchKey: 'pvRotary', label: 'Deye Side Rotary DC PV Switch', rating: '600V DC Load-Break Isolator' };
    deyeGroup.add(rotaryHit);
    clickableObjects.push(rotaryHit);
    switchHandles.pvRotary = { pivot: rotaryPivot, currentAngle: 0, targetAngle: 0, worldPos: new THREE.Vector3(-0.33, 2.30, -2.48) };

    const pwrBtnMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 16), new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.2 }));
    pwrBtnMesh.rotation.z = Math.PI / 2;
    pwrBtnMesh.position.set(0.375, -0.08, 0.21);
    deyeGroup.add(pwrBtnMesh);
    const pwrHit = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.MeshBasicMaterial({ visible: false }));
    pwrHit.position.copy(pwrBtnMesh.position);
    pwrHit.userData = { type: 'switch', switchKey: 'deyePower', label: 'Deye SUN-5K Power Pushbutton', rating: '5000W Hybrid Inverter ON/OFF' };
    deyeGroup.add(pwrHit);
    clickableObjects.push(pwrHit);
    switchHandles.deyePower = { pivot: null, worldPos: new THREE.Vector3(0.43, 2.34, -2.45) };

    // Bottom WiFi Data Logger Stick
    const wifiStick = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.04), matEnamelWhite);
    wifiStick.position.set(0.28, -0.58, 0.22);
    deyeGroup.add(wifiStick);
    const wifiLedMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.4 });
    const wifiLed = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 8), wifiLedMat);
    wifiLed.position.set(0.28, -0.55, 0.242);
    deyeGroup.add(wifiLed);

    // Removable Lower Wiring Cover (Animated Open/Close)
    const deyeCoverPivot = new THREE.Group();
    deyeCoverPivot.position.set(0, -0.24, 0.29);
    deyeGroup.add(deyeCoverPivot);
    const deyeLowerCover = new THREE.Mesh(new THREE.BoxGeometry(0.71, 0.28, 0.03), deyeFrontMat);
    deyeLowerCover.position.set(0, -0.14, 0);
    deyeCoverPivot.add(deyeLowerCover);
    const warnDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.14, 0.12),
      new THREE.MeshBasicMaterial({ map: createLabelTex('⚠', 'HIGH VOLTAGE', '', '#facc15', '#0f172a', '#0f172a') })
    );
    warnDecal.position.set(0, -0.14, 0.017);
    deyeCoverPivot.add(warnDecal);

    // Deye Underside Terminals (PV1, BAT, BMS, GRID, LOAD)
    registerTerminal({ id: 'inv_pv_p',    label: 'Deye PV1 (+)',      rating: 'MPPT 150–425V DC', polarity: 'pos',    parent: deyeGroup, localPos: new THREE.Vector3(-0.27, -0.52, 0.18), scale: 0.85, component: 'deye' });
    registerTerminal({ id: 'inv_pv_n',    label: 'Deye PV1 (-)',      rating: 'MPPT 150–425V DC', polarity: 'neg',    parent: deyeGroup, localPos: new THREE.Vector3(-0.19, -0.52, 0.18), scale: 0.85, component: 'deye' });
    registerTerminal({ id: 'inv_bat_pos', label: 'Deye BAT (+)',      rating: '51.2V DC • 120A',  polarity: 'pos',    parent: deyeGroup, localPos: new THREE.Vector3(-0.08, -0.52, 0.18), scale: 0.95, component: 'deye' });
    registerTerminal({ id: 'inv_bat_neg', label: 'Deye BAT (-)',      rating: '51.2V DC • 120A',  polarity: 'neg',    parent: deyeGroup, localPos: new THREE.Vector3(0.01,  -0.52, 0.18), scale: 0.95, component: 'deye' });
    registerTerminal({ id: 'inv_bms',     label: 'Deye BMS CAN/485',  rating: 'RJ45 LiFePO4 Comms',polarity: 'com',    parent: deyeGroup, localPos: new THREE.Vector3(0.09,  -0.52, 0.18), scale: 0.80, component: 'deye' });
    registerTerminal({ id: 'inv_grid_l',  label: 'Deye GRID IN (L+N)',  rating: '230V AC 50Hz',     polarity: 'ac_l',   parent: deyeGroup, localPos: new THREE.Vector3(0.17,  -0.52, 0.18), scale: 0.85, component: 'deye' });
    registerTerminal({ id: 'inv_load_l',  label: 'Deye LOAD OUT (L+N)', rating: '230V AC Backup',   polarity: 'ac_inv', parent: deyeGroup, localPos: new THREE.Vector3(0.24,  -0.52, 0.18), scale: 0.85, component: 'deye' });
    registerTerminal({ id: 'inv_pe',      label: 'Deye Chassis Earth (PE)', rating: '⏚ Protective Earth', polarity: 'pe', parent: deyeGroup, localPos: new THREE.Vector3(-0.34, -0.52, 0.18), scale: 0.75, component: 'deye' });

    // Standing Floor-Mounted 5.12kWh Deye LiFePO4 Battery
    const batGroup = new THREE.Group();
    batGroup.position.set(0.02, 0.22, -2.42);
    scene.add(batGroup);

    const batPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.34), matDarkSlate);
    batPlinth.position.y = 0.04;
    batGroup.add(batPlinth);

    const batBody = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.78, 0.30), deyeFrontMat);
    batBody.position.y = 0.47; batBody.castShadow = true;
    batGroup.add(batBody);

    const batTopCap = new THREE.Mesh(new THREE.BoxGeometry(0.53, 0.06, 0.31), matDarkSlate);
    batTopCap.position.y = 0.88;
    batGroup.add(batTopCap);

    const bmsCanvas = document.createElement('canvas');
    bmsCanvas.width = 256; bmsCanvas.height = 128;
    const bmsCtx = bmsCanvas.getContext('2d');
    const bmsTex = new THREE.CanvasTexture(bmsCanvas);
    bmsTex.colorSpace = THREE.SRGBColorSpace;

    const bmsScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.16), new THREE.MeshBasicMaterial({ map: bmsTex }));
    bmsScreen.position.set(0, 0.66, 0.153);
    batGroup.add(bmsScreen);

    registerTerminal({ id: 'bat_pos', label: 'Deye 5.12kWh BAT (+)', rating: '51.2V 100Ah LiFePO4', polarity: 'pos', parent: batGroup, localPos: new THREE.Vector3(-0.14, 0.93, 0.02), scale: 1.0, component: 'battery' });
    registerTerminal({ id: 'bat_bms', label: 'Battery BMS CAN Port', rating: 'RJ45 Closed-Loop',    polarity: 'com', parent: batGroup, localPos: new THREE.Vector3(0.0,   0.93, 0.02), scale: 0.85, component: 'battery' });
    registerTerminal({ id: 'bat_neg', label: 'Deye 5.12kWh BAT (-)', rating: '0V DC Common Return', polarity: 'neg', parent: batGroup, localPos: new THREE.Vector3(0.14,  0.93, 0.02), scale: 1.0, component: 'battery' });

    // =========================================================================
    // 8. DIN-RAIL 2P BREAKERS, REPLACEABLE CARTRIDGE SPDs, DC BREAKER & 63A ATS
    // =========================================================================
    const spdCartridges = {};

    function createProtectionBox(x, y, title, mcbLabel, spdLabel, spdColor, isDc) {
      const g = new THREE.Group();
      g.position.set(x, y, -2.66);
      scene.add(g);

      const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.66, 0.14), matEnamelWhite);
      box.position.z = 0.07; box.castShadow = true;
      g.add(box);

      const hdr = new THREE.Mesh(
        new THREE.PlaneGeometry(0.56, 0.12),
        new THREE.MeshBasicMaterial({ map: createLabelTex(title, '', '', '#0f172a', '#ffffff', isDc ? '#f59e0b' : '#a855f7') })
      );
      hdr.position.set(0, 0.25, 0.142);
      g.add(hdr);

      // Slotted DIN Rail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.02), matSteel);
      rail.position.set(0, -0.02, 0.142);
      g.add(rail);

      // 2-Pole MCB Module (Left)
      const mcbBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.30, 0.09), matEnamelWhite);
      mcbBody.position.set(-0.14, -0.02, 0.18);
      g.add(mcbBody);

      const swKey = isDc ? 'pvBreaker' : 'gridBreaker';
      const levPivot = new THREE.Group();
      levPivot.position.set(-0.14, -0.02, 0.23);
      g.add(levPivot);
      const lever = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.036, 0.045),
        new THREE.MeshStandardMaterial({ color: isDc ? 0xdc2626 : 0x7c3aed, roughness: 0.35 })
      );
      lever.position.z = 0.02;
      levPivot.add(lever);
      levPivot.rotation.x = 0.45;

      const hit = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.16), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(-0.14, -0.02, 0.20);
      hit.userData = { type: 'switch', switchKey: swKey, label: mcbLabel, rating: title };
      g.add(hit);
      clickableObjects.push(hit);
      switchHandles[swKey] = { pivot: levPivot, currentAngle: 0.45, targetAngle: 0.45, worldPos: new THREE.Vector3(x - 0.14, y - 0.02, -2.42) };

      // 2-Pole Replaceable Cartridge SPD Module (Right)
      const spdBase = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.30, 0.09), matEnamelWhite);
      spdBase.position.set(0.14, -0.02, 0.18);
      g.add(spdBase);

      const cartMat = new THREE.MeshStandardMaterial({ color: spdColor, roughness: 0.32 });
      const cart = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.18, 0.05), cartMat);
      cart.position.set(0.14, -0.03, 0.225);
      g.add(cart);

      // Green/Red Mechanical Status Flag Window on SPD
      const flagMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.6 });
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.01), flagMat);
      flag.position.set(0.14, 0.08, 0.232);
      g.add(flag);

      const spdHit = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.30, 0.14), new THREE.MeshBasicMaterial({ visible: false }));
      spdHit.position.set(0.14, -0.02, 0.22);
      spdHit.userData = { type: 'spd', spdKey: isDc ? 'pv' : 'ac', label: spdLabel };
      g.add(spdHit);
      clickableObjects.push(spdHit);
      spdCartridges[isDc ? 'pv' : 'ac'] = { flagMat, cart };

      return g;
    }

    // Left Bay: PV 2P 32A 600V DC MCB + 600V DC SPD
    const pvProtBox = createProtectionBox(-1.25, 2.55, 'PV DC PROTECTION', '2P 32A 600V DC MCB', '600V DC Type 2 SPD', 0xea580c, true);
    registerTerminal({ id: 'pv_brk_in_p',  label: 'PV MCB IN (+)',  rating: '600V DC 32A', polarity: 'pos', parent: pvProtBox, localPos: new THREE.Vector3(-0.19,  0.16, 0.18), scale: 0.8, component: 'pv_mcb' });
    registerTerminal({ id: 'pv_brk_in_n',  label: 'PV MCB IN (-)',  rating: '600V DC 32A', polarity: 'neg', parent: pvProtBox, localPos: new THREE.Vector3(-0.09,  0.16, 0.18), scale: 0.8, component: 'pv_mcb' });
    registerTerminal({ id: 'pv_brk_out_p', label: 'PV MCB OUT (+)', rating: 'To MPPT & SPD', polarity: 'pos', parent: pvProtBox, localPos: new THREE.Vector3(-0.19, -0.20, 0.18), scale: 0.8, component: 'pv_mcb' });
    registerTerminal({ id: 'pv_brk_out_n', label: 'PV MCB OUT (-)', rating: 'To MPPT & SPD', polarity: 'neg', parent: pvProtBox, localPos: new THREE.Vector3(-0.09, -0.20, 0.18), scale: 0.8, component: 'pv_mcb' });
    registerTerminal({ id: 'pv_spd_p',     label: 'DC SPD (+)',     rating: '600V DC T2',  polarity: 'pos', parent: pvProtBox, localPos: new THREE.Vector3(0.09,   0.16, 0.18), scale: 0.8, component: 'pv_spd' });
    registerTerminal({ id: 'pv_spd_n',     label: 'DC SPD (-)',     rating: '600V DC T2',  polarity: 'neg', parent: pvProtBox, localPos: new THREE.Vector3(0.19,   0.16, 0.18), scale: 0.8, component: 'pv_spd' });
    registerTerminal({ id: 'pv_spd_pe',    label: 'DC SPD Earth',   rating: '⏚ PE Ground', polarity: 'pe',  parent: pvProtBox, localPos: new THREE.Vector3(0.14,  -0.20, 0.18), scale: 0.8, component: 'pv_spd' });

    // Right Bay: Grid 2P 20A 230V AC MCB + 275V AC SPD
    const acProtBox = createProtectionBox(1.35, 2.55, 'AC GRID PROTECTION', '2P 20A 230V AC MCB', '275V AC Type 2 SPD', 0x0284c7, false);
    registerTerminal({ id: 'grid_brk_out_l', label: 'Grid MCB OUT (L, or L+N cable)', rating: '230V AC 20A', polarity: 'ac_l', parent: acProtBox, localPos: new THREE.Vector3(-0.19, -0.20, 0.18), scale: 0.8, component: 'ac_mcb' });
    registerTerminal({ id: 'grid_brk_out_n', label: 'Grid MCB OUT (N)', rating: 'Neutral Bar', polarity: 'ac_n', parent: acProtBox, localPos: new THREE.Vector3(-0.09, -0.20, 0.18), scale: 0.8, component: 'ac_mcb' });
    registerTerminal({ id: 'ac_spd_l',       label: 'AC SPD (L)',       rating: '275V AC T2',  polarity: 'ac_l', parent: acProtBox, localPos: new THREE.Vector3(0.09,   0.16, 0.18), scale: 0.8, component: 'ac_spd' });
    registerTerminal({ id: 'ac_spd_n',       label: 'AC SPD (N)',       rating: '275V AC T2',  polarity: 'ac_n', parent: acProtBox, localPos: new THREE.Vector3(0.19,   0.16, 0.18), scale: 0.8, component: 'ac_spd' });
    registerTerminal({ id: 'ac_spd_pe',      label: 'AC SPD Earth',     rating: '⏚ PE Ground', polarity: 'pe',   parent: acProtBox, localPos: new THREE.Vector3(0.14,  -0.20, 0.18), scale: 0.8, component: 'ac_spd' });

    // Main PE Protective Earth Busbar
    const peBarGroup = new THREE.Group();
    peBarGroup.position.set(0.05, 1.05, -2.65);
    scene.add(peBarGroup);
    const peBarMesh = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.055, 0.035), new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.35, metalness: 0.6 }));
    peBarGroup.add(peBarMesh);
    registerTerminal({ id: 'pe_bar_l', label: 'Main PE Earth Bar (Left)',  rating: '⏚ Protective Earth', polarity: 'pe', parent: peBarGroup, localPos: new THREE.Vector3(-1.16, 0, 0.02), scale: 0.8, component: 'pe' });
    registerTerminal({ id: 'pe_bar_r', label: 'Main PE Earth Bar (Right)', rating: '⏚ Protective Earth', polarity: 'pe', parent: peBarGroup, localPos: new THREE.Vector3(1.44,  0, 0.02), scale: 0.8, component: 'pe' });

    // 125A DC Battery Breaker & 250A Copper Negative Busbar (Between Inverter & Battery)
    const dcBrkGroup = new THREE.Group();
    dcBrkGroup.position.set(-0.24, 1.48, -2.64);
    scene.add(dcBrkGroup);
    const dcBrkBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.30, 0.12), matDarkSlate);
    dcBrkBox.position.z = 0.06;
    dcBrkGroup.add(dcBrkBox);
    const dcLevPivot = new THREE.Group();
    dcLevPivot.position.set(0, 0, 0.12);
    dcBrkGroup.add(dcLevPivot);
    const dcLev = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.045), new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 }));
    dcLev.position.z = 0.02;
    dcLevPivot.add(dcLev);
    dcLevPivot.rotation.x = 0.45;
    const dcHit = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 0.18), new THREE.MeshBasicMaterial({ visible: false }));
    dcHit.position.set(0, 0, 0.08);
    dcHit.userData = { type: 'switch', switchKey: 'dcBreaker', label: '125A DC Battery Breaker', rating: '51.2V DC Main Isolator' };
    dcBrkGroup.add(dcHit);
    clickableObjects.push(dcHit);
    switchHandles.dcBreaker = { pivot: dcLevPivot, currentAngle: 0.45, targetAngle: 0.45, worldPos: new THREE.Vector3(-0.24, 1.48, -2.48) };

    registerTerminal({ id: 'dc_brk_top', label: '125A DC Breaker Top (+)',    rating: 'To Deye BAT+',   polarity: 'pos', parent: dcBrkGroup, localPos: new THREE.Vector3(0,  0.17, 0.07), scale: 0.85, component: 'dc_brk' });
    registerTerminal({ id: 'dc_brk_bot', label: '125A DC Breaker Bottom (+)', rating: 'From Battery+', polarity: 'pos', parent: dcBrkGroup, localPos: new THREE.Vector3(0, -0.17, 0.07), scale: 0.85, component: 'dc_brk' });

    const busGroup = new THREE.Group();
    busGroup.position.set(0.32, 1.48, -2.64);
    scene.add(busGroup);
    const busBase = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), matDarkSlate);
    busBase.position.z = 0.04;
    busGroup.add(busBase);
    const busBar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.025), matCopper);
    busBar.position.z = 0.085;
    busGroup.add(busBar);
    registerTerminal({ id: 'bus_out', label: '250A Copper Busbar (Top)',    rating: 'To Deye BAT-',   polarity: 'neg', parent: busGroup, localPos: new THREE.Vector3(0,  0.11, 0.07), scale: 0.85, component: 'bus' });
    registerTerminal({ id: 'bus_in',  label: '250A Copper Busbar (Bottom)', rating: 'From Battery-', polarity: 'neg', parent: busGroup, localPos: new THREE.Vector3(0, -0.11, 0.07), scale: 0.85, component: 'bus' });

    // 63A Automatic Changeover Switch (ATS)
    const atsGroup = new THREE.Group();
    atsGroup.position.set(1.35, 1.48, -2.66);
    scene.add(atsGroup);
    const atsBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.14), matEnamelWhite);
    atsBox.position.z = 0.07; atsBox.castShadow = true;
    atsGroup.add(atsBox);
    const atsHdr = new THREE.Mesh(
      new THREE.PlaneGeometry(0.50, 0.10),
      new THREE.MeshBasicMaterial({ map: createLabelTex('63A AUTO CHANGEOVER', '', '', '#0f172a', '#ffffff', '#38bdf8') })
    );
    atsHdr.position.set(0, 0.15, 0.142);
    atsGroup.add(atsHdr);
    const atsDial = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.04), matBrass);
    atsDial.position.set(0, -0.04, 0.15);
    atsGroup.add(atsDial);

    registerTerminal({ id: 'ats_grid_in',  label: 'ATS Grid Input (L+N)',     rating: 'Utility 230V AC', polarity: 'ac_l',   parent: atsGroup, localPos: new THREE.Vector3(-0.14,  0.24, 0.08), scale: 0.82, component: 'ats' });
    registerTerminal({ id: 'ats_inv_in',   label: 'ATS Inverter Input (L+N)', rating: 'Deye 230V AC',    polarity: 'ac_inv', parent: atsGroup, localPos: new THREE.Vector3(0.14,   0.24, 0.08), scale: 0.82, component: 'ats' });
    registerTerminal({ id: 'ats_load_out', label: 'ATS Load Output (L+N)',    rating: 'To Estate Loads', polarity: 'ac_out', parent: atsGroup, localPos: new THREE.Vector3(0.0,   -0.24, 0.08), scale: 0.85, component: 'ats' });

    // =========================================================================
    // 9. 4×450W SOLAR CARPORT (ILLUMINATED UNDER-CANOPY) & PARKED SEDAN
    // =========================================================================
    const carportGroup = new THREE.Group();
    carportGroup.position.set(-4.35, 0.07, -0.95);
    scene.add(carportGroup);

    // 4 Galvanized Steel Carport Columns
    [[-1.75, -1.75], [1.75, -1.75], [-1.75, 1.75], [1.75, 1.75]].forEach(([cx, cz]) => {
      const h = cz < 0 ? 2.65 : 2.35;
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.11, h, 0.11), matDarkSteel);
      col.position.set(cx, h / 2, cz); col.castShadow = true;
      carportGroup.add(col);
    });

    const canopyTiltGroup = new THREE.Group();
    canopyTiltGroup.position.set(0, 2.52, 0);
    canopyTiltGroup.rotation.x = 0.085;
    carportGroup.add(canopyTiltGroup);

    // Aluminum Mounting Rails
    [-1.25, -0.42, 0.42, 1.25].forEach(rz => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.055, 0.055), matSteel);
      rail.position.set(0, -0.04, rz);
      canopyTiltGroup.add(rail);
    });

    const solarTex = createSolarTexture();
    const solarMat = new THREE.MeshPhysicalMaterial({ map: solarTex, roughness: 0.15, metalness: 0.12, clearcoat: 0.95 });
    const panelCoords = [[-0.95, -0.88], [0.95, -0.88], [-0.95, 0.88], [0.95, 0.88]];
    let shadeCoverMesh = null;

    panelCoords.forEach(([px, pz], idx) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.05, 1.62), matSteel);
      frame.position.set(px, 0.01, pz); frame.castShadow = true;
      canopyTiltGroup.add(frame);

      const cells = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.016, 1.54), solarMat);
      cells.position.set(px, 0.032, pz);
      canopyTiltGroup.add(cells);

      // Under-Panel Junction Box & Silkscreen Label for Manual Array Wiring
      const jBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.18), matDarkSlate);
      jBox.position.set(px, -0.035, pz);
      canopyTiltGroup.add(jBox);

      const underLbl = new THREE.Mesh(
        new THREE.PlaneGeometry(0.72, 0.28),
        new THREE.MeshBasicMaterial({ map: createLabelTex(`PANEL ${idx + 1}`, '450W • 49.5V Voc', '+ RED  |  - BLK', '#0f172a', '#ffffff', '#38bdf8'), side: THREE.DoubleSide })
      );
      underLbl.rotation.x = Math.PI / 2;
      underLbl.position.set(px, -0.022, pz + 0.34);
      canopyTiltGroup.add(underLbl);

      registerTerminal({ id: `p${idx + 1}_p`, label: `Panel ${idx + 1} MC4 (+)`, rating: '450W • 49.5V Voc', polarity: 'pos', parent: canopyTiltGroup, localPos: new THREE.Vector3(px - 0.16, -0.075, pz), scale: 1.05, component: 'panel' });
      registerTerminal({ id: `p${idx + 1}_n`, label: `Panel ${idx + 1} MC4 (-)`, rating: '450W • 11.6A Isc', polarity: 'neg', parent: canopyTiltGroup, localPos: new THREE.Vector3(px + 0.16, -0.075, pz), scale: 1.05, component: 'panel' });

      if (idx === 0) {
        shadeCoverMesh = new THREE.Mesh(
          new THREE.BoxGeometry(1.68, 0.025, 1.52),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, transparent: true, opacity: 0.86, roughness: 0.95 })
        );
        shadeCoverMesh.position.set(px, 0.055, pz);
        shadeCoverMesh.visible = false;
        canopyTiltGroup.add(shadeCoverMesh);
      }
    });

    // PV Combiner Box on Rear-Right Carport Post
    const combBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.20), matDarkSteel);
    combBox.position.set(1.75, 1.72, -1.62);
    carportGroup.add(combBox);
    const combLbl = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.14),
      new THREE.MeshBasicMaterial({ map: createLabelTex('PV COMBINER', '4×450W = 1800W', '', '#0f172a', '#ffffff', '#f59e0b') })
    );
    combLbl.position.set(0, 0.10, 0.102);
    combBox.add(combLbl);

    registerTerminal({ id: 'comb_p', label: 'Carport Combiner (+)', rating: 'Array (+) Output', polarity: 'pos', parent: combBox, localPos: new THREE.Vector3(-0.08, -0.23, 0.02), scale: 1.0, component: 'combiner' });
    registerTerminal({ id: 'comb_n', label: 'Carport Combiner (-)', rating: 'Array (-) Return', polarity: 'neg', parent: combBox, localPos: new THREE.Vector3(0.08,  -0.23, 0.02), scale: 1.0, component: 'combiner' });

    // Parked Sedan on Front Driveway (Leaves Under-Canopy Open for Manual Wiring)
    const carGroup = new THREE.Group();
    carGroup.position.set(-4.35, 0.07, 4.35);
    scene.add(carGroup);
    const carBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.56, 3.85),
      new THREE.MeshPhysicalMaterial({ color: 0x1e3a8a, roughness: 0.22, metalness: 0.65, clearcoat: 0.9 })
    );
    carBody.position.y = 0.56; carBody.castShadow = true;
    carGroup.add(carBody);
    const carCabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.48, 1.95),
      new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.4, clearcoat: 0.9 })
    );
    carCabin.position.set(0, 1.04, -0.15);
    carGroup.add(carCabin);
    [[-0.86, -1.18], [0.86, -1.18], [-0.86, 1.18], [0.86, 1.18]].forEach(([wx, wz]) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 18), matTire);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.32, wz);
      carGroup.add(wheel);
    });

    // =========================================================================
    // 10. LIVING & KITCHEN APPLIANCES (STRIP, 40W LAMP, REALISTIC FAN, FREEZER)
    // =========================================================================
    // Kitchen Counter & 3-Way AC Distribution Strip
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.88, 0.72), matBirch);
    counter.position.set(3.8, 0.66, -2.35); counter.castShadow = true; counter.receiveShadow = true;
    scene.add(counter);

    const stripGroup = new THREE.Group();
    stripGroup.position.set(3.15, 1.13, -2.28);
    scene.add(stripGroup);
    const stripBody = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.14), matEnamelWhite);
    stripGroup.add(stripBody);
    registerTerminal({ id: 'strip_in', label: 'Power Strip AC Input', rating: '230V AC 13A',  polarity: 'ac_out', parent: stripGroup, localPos: new THREE.Vector3(-0.34, 0.01, 0), scale: 0.85, component: 'strip' });
    registerTerminal({ id: 'strip_1',  label: 'Outlet 1 (Lamp)',      rating: '230V AC Out',  polarity: 'ac_out', parent: stripGroup, localPos: new THREE.Vector3(-0.14, 0.04, 0), scale: 0.80, component: 'strip' });
    registerTerminal({ id: 'strip_2',  label: 'Outlet 2 (Fan)',       rating: '230V AC Out',  polarity: 'ac_out', parent: stripGroup, localPos: new THREE.Vector3(0.05,  0.04, 0), scale: 0.80, component: 'strip' });
    registerTerminal({ id: 'strip_3',  label: 'Outlet 3 (Freezer)',   rating: '230V AC Out',  polarity: 'ac_out', parent: stripGroup, localPos: new THREE.Vector3(0.24,  0.04, 0), scale: 0.80, component: 'strip' });

    // 40W Industrial Cage Work Lamp
    const lampGroup = new THREE.Group();
    lampGroup.position.set(4.45, 1.10, -2.32);
    scene.add(lampGroup);
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 16), matDarkSteel);
    lampBase.position.y = 0.025;
    lampGroup.add(lampBase);
    const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.36, 10), matBrass);
    lampStem.position.y = 0.20;
    lampGroup.add(lampStem);
    const lampBulbMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0 });
    const lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 14), lampBulbMat);
    lampBulb.position.y = 0.42;
    lampGroup.add(lampBulb);
    const lampPointLight = new THREE.PointLight(0xfbbf24, 0, 4.5);
    lampPointLight.position.y = 0.45;
    lampGroup.add(lampPointLight);
    registerTerminal({ id: 'lamp_in', label: 'Work Lamp Plug (40W)', rating: '230V AC • 40W', polarity: 'ac_out', parent: lampGroup, localPos: new THREE.Vector3(-0.14, 0.03, 0.05), scale: 0.82, component: 'lamp' });

    // Super-Realistic 16" Standing Pedestal Fan (65W)
    const fanGroup = new THREE.Group();
    fanGroup.position.set(5.45, 0.22, -1.65);
    scene.add(fanGroup);

    // Weighted Contoured Base + Telescopic Chrome Stand + Speed Control Pod
    const fanBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.055, 24), matDarkSlate);
    fanBase.position.y = 0.028; fanBase.castShadow = true;
    fanGroup.add(fanBase);
    const fanLowerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.58, 16), matDarkSlate);
    fanLowerPole.position.y = 0.34;
    fanGroup.add(fanLowerPole);
    const fanPod = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.06), matEnamelWhite);
    fanPod.position.set(0, 0.58, 0.025);
    fanGroup.add(fanPod);
    const fanCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.05, 16), matSteel);
    fanCollar.position.y = 0.64;
    fanGroup.add(fanCollar);
    const fanChromeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.56, 16), matSteel);
    fanChromeTube.position.y = 0.92;
    fanGroup.add(fanChromeTube);

    // Oscillating Head, Aerodynamic Motor Housing, 5 Swept Blades & Radial Wire Grille
    const fanOscPivot = new THREE.Group();
    fanOscPivot.position.set(0, 1.24, 0);
    fanGroup.add(fanOscPivot);

    const fanMotor = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.18, 18), matEnamelWhite);
    fanMotor.rotation.x = Math.PI / 2;
    fanMotor.position.z = -0.04;
    fanOscPivot.add(fanMotor);

    const fanBladePivot = new THREE.Group();
    fanBladePivot.position.set(0, 0, 0.07);
    fanOscPivot.add(fanBladePivot);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.06, 16), matDarkSlate);
    spinner.rotation.x = Math.PI / 2;
    fanBladePivot.add(spinner);

    const bladeMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, roughness: 0.15, clearcoat: 0.9 });
    for (let b = 0; b < 5; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.21, 0.008), bladeMat);
      const a = (b / 5) * Math.PI * 2;
      blade.position.set(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0);
      blade.rotation.z = a + Math.PI / 2;
      blade.rotation.y = 0.36;
      fanBladePivot.add(blade);
    }

    // Front & Rear Chrome Wire Grille Rings + Radial Spokes
    [-0.03, 0.055].forEach(gz => {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.006, 8, 32), matSteel);
      rim.position.z = gz;
      fanOscPivot.add(rim);
      for (let s = 0; s < 12; s++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.52, 6), matSteel);
        spoke.position.z = gz;
        spoke.rotation.z = (s / 12) * Math.PI;
        fanOscPivot.add(spoke);
      }
    });

    registerTerminal({ id: 'fan_in', label: 'Standing Fan Plug (65W)', rating: '230V AC • 65W', polarity: 'ac_out', parent: fanGroup, localPos: new THREE.Vector3(-0.22, 0.05, -0.14), scale: 0.85, component: 'fan' });

    // Openable 180W Chest Deep Freezer with Removable Water Bottles
    const freezerGroup = new THREE.Group();
    freezerGroup.position.set(6.85, 0.22, -2.15);
    scene.add(freezerGroup);

    const fzCab = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.82, 0.68), matEnamelWhite);
    fzCab.position.y = 0.41; fzCab.castShadow = true;
    freezerGroup.add(fzCab);

    const fzWell = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 0.56), matDarkSlate);
    fzWell.position.y = 0.81;
    freezerGroup.add(fzWell);

    const bottleMeshes = [];
    const bottleMat = new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.85, roughness: 0.1, clearcoat: 1.0 });
    for (let i = 0; i < 8; i++) {
      const btl = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.19, 12), bottleMat);
      btl.position.set(-0.36 + (i % 4) * 0.24, 0.88, -0.12 + Math.floor(i / 4) * 0.24);
      btl.userData = { type: 'bottle', idx: i, label: 'Chilled Water Bottle (Click to Take)' };
      freezerGroup.add(btl);
      clickableObjects.push(btl);
      bottleMeshes.push(btl);
    }

    const fzLidPivot = new THREE.Group();
    fzLidPivot.position.set(0, 0.83, -0.34);
    freezerGroup.add(fzLidPivot);
    const fzLid = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.07, 0.70), matEnamelWhite);
    fzLid.position.set(0, 0.035, 0.34); fzLid.castShadow = true;
    fzLid.userData = { type: 'freezerLid', label: 'Chest Freezer Lid (Click to Open/Close)' };
    fzLidPivot.add(fzLid);
    clickableObjects.push(fzLid);

    const fzCanvas = document.createElement('canvas');
    fzCanvas.width = 192; fzCanvas.height = 64;
    const fzCtx = fzCanvas.getContext('2d');
    const fzTex = new THREE.CanvasTexture(fzCanvas);
    fzTex.colorSpace = THREE.SRGBColorSpace;
    const fzDisp = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.08), new THREE.MeshBasicMaterial({ map: fzTex }));
    fzDisp.position.set(0.36, 0.22, 0.342);
    freezerGroup.add(fzDisp);

    registerTerminal({ id: 'freezer_in', label: 'Chest Freezer Plug (180W)', rating: '230V AC • 180W', polarity: 'ac_out', parent: freezerGroup, localPos: new THREE.Vector3(-0.62, 0.12, -0.18), scale: 0.85, component: 'freezer' });

    // =========================================================================
    // 11. CLEAN ORTHOGONAL WIRING ENGINE & PROCEDURAL SOUND EFFECTS
    // =========================================================================
    const wireMeshes = [];
    const flowPulses = [];

    // Web Audio API Sound Effects
    let audioCtx = null;
    function playTone(freqs, type = 'sine', dur = 0.12, gainVal = 0.08, step = 0.05) {
      if (!state.soundOn) return;
      try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const now = audioCtx.currentTime;
        freqs.forEach((f, idx) => {
          const osc = audioCtx.createOscillator();
          const g = audioCtx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(f, now + idx * step);
          g.gain.setValueAtTime(gainVal, now + idx * step);
          g.gain.exponentialRampToValueAtTime(0.0001, now + idx * step + dur);
          osc.connect(g); g.connect(audioCtx.destination);
          osc.start(now + idx * step);
          osc.stop(now + idx * step + dur);
        });
      } catch (e) {}
    }

    const sfx = {
      select: () => playTone([620], 'triangle', 0.06, 0.06),
      connect: () => playTone([523.25, 783.99], 'sine', 0.14, 0.09, 0.055),
      complete: () => playTone([523.25, 659.25, 783.99, 1046.5], 'triangle', 0.24, 0.10, 0.07),
      disconnect: () => playTone([420, 290], 'sine', 0.11, 0.07, 0.05),
      wrong: () => playTone([165, 145], 'sawtooth', 0.18, 0.09, 0.11),
      short: () => playTone([110, 95, 130], 'square', 0.22, 0.11, 0.06)
    };

    function createRoundedCurve(points, radius = 0.032) {
      const path = new THREE.CurvePath();
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i], p1 = points[i + 1];
        const prev = i > 0 ? points[i - 1] : null;
        const next = i < points.length - 2 ? points[i + 2] : null;
        let start = p0.clone(), end = p1.clone();
        if (prev) {
          const d = p1.clone().sub(p0);
          const r = Math.min(radius, d.length() * 0.35);
          start.add(d.normalize().multiplyScalar(r));
        }
        if (next) {
          const d = p0.clone().sub(p1);
          const r = Math.min(radius, d.length() * 0.35);
          end.add(d.normalize().multiplyScalar(r));
        }
        if (start.distanceTo(end) > 0.0005) path.add(new THREE.LineCurve3(start, end));
        if (next) {
          const dNext = next.clone().sub(p1);
          const rNext = Math.min(radius, dNext.length() * 0.35);
          const cornerEnd = p1.clone().add(dNext.normalize().multiplyScalar(rNext));
          path.add(new THREE.QuadraticBezierCurve3(end, p1.clone(), cornerEnd));
        }
      }
      return path;
    }

    function buildSystemWaypoints(idA, idB, role) {
      const pA = terminals[idA].pos.clone();
      const pB = terminals[idB].pos.clone();
      const zLane = -2.625;

      if (role === 'dc_bat_neg' || role === 'dc_bat_pos') {
        return [pA, new THREE.Vector3(pA.x, pA.y + 0.08, pA.z), new THREE.Vector3(pB.x, pA.y + 0.08, zLane), pB];
      }
      if (role === 'dc_inv_neg' || role === 'dc_inv_pos') {
        return [pA, new THREE.Vector3(pA.x, 1.72, zLane), new THREE.Vector3(pB.x, 1.72, zLane), pB];
      }
      if (role === 'bms_com') {
        return [pA, new THREE.Vector3(pA.x, 1.48, -2.54), new THREE.Vector3(pB.x, 1.82, -2.54), pB];
      }
      if (role === 'pv_in_p' || role === 'pv_in_n') {
        const xOff = role === 'pv_in_p' ? -1.58 : -1.52;
        return [
          new THREE.Vector3(pA.x, 0.32, pA.z),
          new THREE.Vector3(xOff, 0.32, zLane),
          new THREE.Vector3(xOff, 3.18, zLane),
          new THREE.Vector3(pB.x, 3.18, zLane),
          pB
        ];
      }
      if (role === 'pv_mppt_p' || role === 'pv_mppt_n') {
        const yLane = role === 'pv_mppt_p' ? 1.75 : 1.69;
        return [pA, new THREE.Vector3(pA.x, yLane, zLane), new THREE.Vector3(pB.x, yLane, zLane), pB];
      }
      if (role === 'pv_spd_p' || role === 'pv_spd_n') {
        const xLoop = role === 'pv_spd_p' ? -1.62 : -1.56;
        const yTop = role === 'pv_spd_p' ? 2.98 : 2.93;
        return [
          pA,
          new THREE.Vector3(pA.x, 2.24, zLane),
          new THREE.Vector3(xLoop, 2.24, zLane),
          new THREE.Vector3(xLoop, yTop, zLane),
          new THREE.Vector3(pB.x, yTop, zLane),
          pB
        ];
      }
      if (role === 'ac_spd_l' || role === 'ac_spd_n') {
        const xLoop = role === 'ac_spd_l' ? 1.72 : 1.66;
        const yTop = role === 'ac_spd_l' ? 2.98 : 2.93;
        return [
          pA,
          new THREE.Vector3(pA.x, 2.24, zLane),
          new THREE.Vector3(xLoop, 2.24, zLane),
          new THREE.Vector3(xLoop, yTop, zLane),
          new THREE.Vector3(pB.x, yTop, zLane),
          pB
        ];
      }
      if (role === 'grid_inv_l') {
        return [pA, new THREE.Vector3(pA.x, 1.75, zLane), new THREE.Vector3(pB.x, 1.75, zLane), pB];
      }
      if (role === 'ats_grid') {
        return [pA, new THREE.Vector3(pA.x, 1.98, zLane), new THREE.Vector3(pB.x, 1.98, zLane), pB];
      }
      if (role === 'ats_inv') {
        return [pA, new THREE.Vector3(pA.x, 1.82, zLane), new THREE.Vector3(pB.x, 1.82, zLane), pB];
      }
      if (role === 'strip_feed') {
        return [pA, new THREE.Vector3(pA.x, 0.92, zLane), new THREE.Vector3(2.55, 0.92, zLane), new THREE.Vector3(2.55, pB.y, pB.z), pB];
      }
      if (role === 'load_lamp' || role === 'load_fan' || role === 'load_freezer' || role === 'plug') {
        return [pA, new THREE.Vector3(pA.x, pA.y + 0.08, pA.z), new THREE.Vector3(pB.x, pB.y + 0.08, pB.z), pB];
      }
      if (role === 'inv_pe') {
        return [pA, new THREE.Vector3(pA.x, 1.66, zLane), new THREE.Vector3(pB.x, 1.66, zLane), pB];
      }
      // Free-form wire: run along the wall lane when both ends are on the equipment wall,
      // otherwise lift it clear and drop it to the far terminal.
      const onWall = p => p.z < -2.0 && p.z > -3.2;
      if (onWall(pA) && onWall(pB)) {
        const y = (pA.y + pB.y) / 2 + 0.05;
        return [pA, new THREE.Vector3(pA.x, y, zLane), new THREE.Vector3(pB.x, y, zLane), pB];
      }
      const lift = Math.max(pA.y, pB.y) + 0.35;
      return [pA, new THREE.Vector3(pA.x, lift, pA.z), new THREE.Vector3(pB.x, lift, pB.z), pB];
    }

    function addCrimpEnd(pos, dir, colorHex, radius) {
      const g = new THREE.Group();
      g.position.copy(pos);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      g.quaternion.copy(q);
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.35, radius * 1.35, 0.028, 12), matBrass);
      lug.position.y = 0.014;
      g.add(lug);
      const boot = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.25, radius * 1.25, 0.032, 12),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4 })
      );
      boot.position.y = 0.042;
      g.add(boot);
      return g;
    }

    function createWireVisual(idA, idB, polarity, role, isArray = false) {
      const colorHex = POLARITY_COLORS[polarity] || 0x94a3b8;
      const radius = (role && role.startsWith('dc_')) ? 0.016 : 0.011;
      let pts;
      if (isArray) {
        const pA = terminals[idA].pos.clone();
        const pB = terminals[idB].pos.clone();
        const yRail = 2.46;
        pts = [
          pA,
          new THREE.Vector3(pA.x, yRail, pA.z),
          new THREE.Vector3(pB.x, yRail, pA.z),
          new THREE.Vector3(pB.x, yRail, pB.z),
          pB
        ];
      } else {
        pts = buildSystemWaypoints(idA, idB, role);
      }
      const curve = createRoundedCurve(pts, isArray ? 0.025 : 0.03);
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 56, radius, 10, false),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.36, metalness: 0.08 })
      );
      mesh.castShadow = true;
      scene.add(mesh);

      const dA = pts[1].clone().sub(pts[0]);
      const dB = pts[pts.length - 2].clone().sub(pts[pts.length - 1]);
      const endA = addCrimpEnd(pts[0], dA, colorHex, radius);
      const endB = addCrimpEnd(pts[pts.length - 1], dB, colorHex, radius);
      scene.add(endA, endB);

      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.65, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      pulse.visible = false;
      scene.add(pulse);

      const entry = { idA, idB, polarity, role, isArray, mesh, endA, endB, curve, pulse, t: Math.random(), domain: studDomain(idA) };
      mesh.userData = { type: 'wire', entry };
      clickableObjects.push(mesh);
      wireMeshes.push(entry);
      flowPulses.push(entry);
      return entry;
    }

    function hasConn(a, b) {
      return state.wires.some(w => (w.a === a && w.b === b) || (w.a === b && w.b === a));
    }
    function hasArrConn(a, b) {
      return state.arrayWires.some(w => (w.a === a && w.b === b) || (w.a === b && w.b === a));
    }

    function disposeWire(w) {
      const ci = clickableObjects.indexOf(w.mesh);
      if (ci >= 0) clickableObjects.splice(ci, 1);
      [w.mesh, w.endA, w.endB, w.pulse].forEach(o => {
        scene.remove(o);
        o.traverse(n => {
          if (n.geometry) n.geometry.dispose();
          if (n.material && n.material !== matBrass) n.material.dispose();
        });
      });
    }

    function removeAllWires() {
      wireMeshes.forEach(disposeWire);
      wireMeshes.length = 0;
      flowPulses.length = 0;
      state.wires = [];
      state.arrayWires = [];
      syncEngineWires();
    }

    /** Send the learner's wiring to the engine (stud wires become conductor wires). */
    function syncEngineWires() {
      const all = [...state.wires, ...state.arrayWires];
      sim.wires = toEngineWires(all);
      state.plugged = pluggedAppliances(all);
    }

    function removeWireEntry(entry) {
      const match = w => (w.a === entry.idA && w.b === entry.idB) || (w.a === entry.idB && w.b === entry.idA);
      if (entry.isArray) state.arrayWires = state.arrayWires.filter(w => !match(w));
      else state.wires = state.wires.filter(w => !match(w));
      disposeWire(entry);
      wireMeshes.splice(wireMeshes.indexOf(entry), 1);
      const pi = flowPulses.indexOf(entry);
      if (pi >= 0) flowPulses.splice(pi, 1);
      syncEngineWires();
      sfx.disconnect();
      showToast('Wire Removed', `${terminals[entry.idA].label} to ${terminals[entry.idB].label}`);
      updateUI();
    }

    function applyArrayPreset(preset) {
      // Remove existing array wires only
      for (let i = wireMeshes.length - 1; i >= 0; i--) {
        if (wireMeshes[i].isArray) {
          const w = wireMeshes[i];
          disposeWire(w);
          wireMeshes.splice(i, 1);
          const pi = flowPulses.indexOf(w);
          if (pi >= 0) flowPulses.splice(pi, 1);
        }
      }
      state.arrayWires = [];

      const pairs = preset === '4S' ? [
        ['comb_p', 'p1_p', 'pos'], ['p1_n', 'p2_p', 'pos'], ['p2_n', 'p3_p', 'pos'], ['p3_n', 'p4_p', 'pos'], ['p4_n', 'comb_n', 'neg']
      ] : preset === '2S2P' ? [
        ['comb_p', 'p1_p', 'pos'], ['p1_n', 'p2_p', 'pos'], ['p2_n', 'comb_n', 'neg'],
        ['comb_p', 'p3_p', 'pos'], ['p3_n', 'p4_p', 'pos'], ['p4_n', 'comb_n', 'neg']
      ] : preset === '4P' ? [
        ['comb_p', 'p1_p', 'pos'], ['comb_p', 'p2_p', 'pos'], ['comb_p', 'p3_p', 'pos'], ['comb_p', 'p4_p', 'pos'],
        ['comb_n', 'p1_n', 'neg'], ['comb_n', 'p2_n', 'neg'], ['comb_n', 'p3_n', 'neg'], ['comb_n', 'p4_n', 'neg']
      ] : [];

      pairs.forEach(([a, b, pol]) => {
        state.arrayWires.push({ a, b, polarity: pol });
        createWireVisual(a, b, pol, 'array', true);
      });
      syncEngineWires();
      if (pairs.length) sfx.connect(); else sfx.disconnect();
      updateUI();
    }

    function autoWireAll() {
      removeAllWires();
      REQUIRED_CONNECTIONS.forEach(c => {
        state.wires.push({ a: c.a, b: c.b, role: c.role });
        createWireVisual(c.a, c.b, c.polarity, c.role, false);
      });
      applyArrayPreset('4S');
      syncEngineWires();
      state.switches.dcBreaker = true;
      state.switches.pvBreaker = true;
      state.switches.pvRotary = true;
      state.switches.deyePower = true;
      state.switches.gridBreaker = true;
      sfx.complete();
      updateUI();
      sim.acknowledge();
      showToast('Reference Build Loaded', `All ${REQUIRED_CONNECTIONS.length} reference circuits + 4S carport string wired and switched on.`);
    }

    // =========================================================================
    // 12. INTERACTION, RAYCASTING & TOAST FEEDBACK
    // =========================================================================
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    function showToast(title, msg) {
      const t = document.getElementById('toast');
      document.getElementById('toast-title').textContent = title;
      document.getElementById('toast-msg').textContent = msg;
      t.classList.remove('opacity-0');
      clearTimeout(t._timer);
      t._timer = setTimeout(() => t.classList.add('opacity-0'), 3400);
    }

    function handleTerminalClick(ud) {
      // Multimeter black-probe picking takes precedence over wiring.
      if (state.pickingProbe) {
        const c = STUD_CONDUCTORS[ud.id];
        state.pickingProbe = false;
        if (!c) { showToast('Black Probe', 'Plug and outlet pins cannot be probed here.'); return; }
        state.blackProbe = { stud: ud.id, conductor: c[c.length > 1 ? 1 : 0] };
        syncProbeButton();
        showToast('Black Probe Placed', `${ud.label}. Hover any terminal to read the voltage against it.`);
        return;
      }
      if (!state.selectedTerminalId) {
        state.selectedTerminalId = ud.id;
        selectRing.position.copy(terminals[ud.id].pos);
        selectRing.visible = true;
        sfx.select();
        return;
      }
      const idA = state.selectedTerminalId;
      const idB = ud.id;
      state.selectedTerminalId = null;
      selectRing.visible = false;
      if (idA === idB) { sfx.disconnect(); return; }

      if (hasConn(idA, idB) || hasArrConn(idA, idB)) {
        sfx.wrong();
        showToast('Already Wired', 'Click the wire itself to remove it.');
        return;
      }

      // Plugs only fit socket outlets: that is mechanical, not a judgement on the learner.
      const plugA = isPlugSide(idA), plugB = isPlugSide(idB);
      if (plugA || plugB) {
        const ok = (OUTLETS.includes(idA) && idB in PLUGS) || (OUTLETS.includes(idB) && idA in PLUGS);
        if (!ok) {
          sfx.wrong();
          showToast('Does Not Fit', 'An appliance plug only goes into a socket outlet on the power strip.');
          return;
        }
        state.wires.push({ a: idA, b: idB, role: 'plug' });
        createWireVisual(idA, idB, 'ac_out', 'plug', false);
        syncEngineWires();
        sfx.connect();
        updateUI();
        return;
      }

      const isArr = id => /^p\d_[pn]$/.test(id) || id.startsWith('comb_');
      if (isArr(idA) && isArr(idB)) {
        state.arrayWires.push({ a: idA, b: idB, polarity: terminals[idA].polarity });
        createWireVisual(idA, idB, terminals[idA].polarity, 'array', true);
        syncEngineWires();
        sfx.connect();
        updateUI();
        return;
      }

      // Any other connection is allowed. The engine works out what it does.
      const req = REQUIRED_CONNECTIONS.find(c => (c.a === idA && c.b === idB) || (c.a === idB && c.b === idA));
      const a = req ? req.a : idA, b = req ? req.b : idB;
      state.wires.push({ a, b, role: req ? req.role : 'free' });
      createWireVisual(a, b, terminals[a].polarity, req ? req.role : 'free', false);
      syncEngineWires();
      if (!req && state.mode === 'beginner') {
        showToast('Not in the Guided Plan', 'Wire allowed. Switch on and watch what the system does, or click the wire to remove it.');
      }
      if (REQUIRED_CONNECTIONS.every(c => hasConn(c.a, c.b))) sfx.complete();
      else sfx.connect();
      updateUI();
    }

    renderer.domElement.addEventListener('pointermove', e => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableObjects, false);
      const hit = hits.length ? hits[0].object : null;
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      if (hit && hit.userData.type === 'wire') {
        document.getElementById('mm-label').textContent = 'Wire: click to remove it';
      }
      if (hit && hit.userData.type === 'terminal') {
        updateMultimeter(hit.userData);
      }
    });

    let downPos = null;
    renderer.domElement.addEventListener('pointerdown', e => {
      downPos = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
    });

    renderer.domElement.addEventListener('pointerup', e => {
      if (e.button !== 0 || !downPos) return;
      const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      downPos = null;
      if (moved > 6) return; // was a camera drag, not a click
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableObjects, false);
      if (!hits.length) return;
      const ud = hits[0].object.userData;

      if (ud.type === 'terminal') {
        handleTerminalClick(ud);
        updateMultimeter(ud);
      } else if (ud.type === 'wire') {
        removeWireEntry(ud.entry);
      } else if (ud.type === 'switch') {
        state.switches[ud.switchKey] = !state.switches[ud.switchKey];
        pushSwitchesToEngine();
        sfx.select();
        showToast(ud.label, `${ud.label} is now ${state.switches[ud.switchKey] ? 'ON (Closed)' : 'OFF (Open)'}`);
        updateUI();
      } else if (ud.type === 'spd') {
        if (ud.spdKey === 'pv' && state.faults.pvSpdBlown) {
          state.faults.pvSpdBlown = false;
          sfx.connect();
          showToast('600V DC SPD Replaced', 'Fresh green SPD cartridge installed!');
        } else if (ud.spdKey === 'ac' && state.faults.acSpdBlown) {
          state.faults.acSpdBlown = false;
          sfx.connect();
          showToast('275V AC SPD Replaced', 'Fresh green AC SPD cartridge installed!');
        } else {
          showToast(ud.label, 'Cartridge status window is GREEN (Healthy).');
        }
      } else if (ud.type === 'freezerLid') {
        state.freezerOpen = !state.freezerOpen;
        sfx.select();
      } else if (ud.type === 'bottle') {
        if (!state.freezerOpen) {
          state.freezerOpen = true;
          sfx.select();
          return;
        }
        bottleMeshes[ud.idx].visible = !bottleMeshes[ud.idx].visible;
        state.elec.bottlesRemaining = bottleMeshes.filter(b => b.visible).length;
        sfx.disconnect();
        showToast('Chest Freezer', `${state.elec.bottlesRemaining} chilled water bottles inside.`);
      }
    });

    // =========================================================================
    // 13. ELECTRICAL PHYSICS, FAULT LAB & LIVE LCD RENDERERS
    // =========================================================================
    // Per-panel 450W specs: Voc 49.5V, Vmp 41.5V, Imp 10.85A, Isc 11.6A
    function evaluateArrayTopology() {
      const has4S = hasArrConn('comb_p', 'p1_p') && hasArrConn('p1_n', 'p2_p') && hasArrConn('p2_n', 'p3_p') && hasArrConn('p3_n', 'p4_p') && hasArrConn('p4_n', 'comb_n');
      if (has4S) return { name: '4S Series', voc: 198.0, vmp: 166.0, strings: 1, panelsPerString: 4 };

      const has2S2P = hasArrConn('comb_p', 'p1_p') && hasArrConn('p1_n', 'p2_p') && hasArrConn('p2_n', 'comb_n') &&
                      hasArrConn('comb_p', 'p3_p') && hasArrConn('p3_n', 'p4_p') && hasArrConn('p4_n', 'comb_n');
      if (has2S2P) return { name: '2S2P Series-Parallel', voc: 99.0, vmp: 83.0, strings: 2, panelsPerString: 2 };

      const has4P = ['p1_p', 'p2_p', 'p3_p', 'p4_p'].every(p => hasArrConn('comb_p', p)) &&
                    ['p1_n', 'p2_n', 'p3_n', 'p4_n'].every(n => hasArrConn('comb_n', n));
      if (has4P) return { name: '4P Parallel', voc: 49.5, vmp: 41.5, strings: 4, panelsPerString: 1 };

      return { name: 'Open Circuit', voc: 0, vmp: 0, strings: 0, panelsPerString: 0 };
    }

    // ---------------------------------------------------------------------
    // Engine coupling. The engine runs a few times a second on accelerated
    // time; the scene animates every frame from the latest snapshot.
    // ---------------------------------------------------------------------
    const ENGINE_PERIOD = 0.25; // real seconds between engine steps
    let engineAccum = ENGINE_PERIOD;
    state.plugged = new Set();
    const LOAD_DEFS = [
      { id: 'lamp', label: 'Work lamp', watts: 40 },
      { id: 'fan', label: 'Pedestal fan', watts: 65 },
      { id: 'freezer', label: 'Chest freezer', watts: 180 },
    ];

    function pushSwitchesToEngine() {
      sim.set('dcBreaker', state.switches.dcBreaker);
      sim.set('pvBreaker', state.switches.pvBreaker);
      sim.set('gridBreaker', state.switches.gridBreaker);
      sim.set('pvIsolator', state.switches.pvRotary);
      sim.set('inverterPower', state.switches.deyePower && !state.faults.deyeSurgeFault);
      sim.set('gridSupply', state.gridSupplyOn);
    }

    function runEngine(simDt) {
      pushSwitchesToEngine();
      sim.conditions.irradiance = state.sunIrradiance;
      sim.conditions.gridVoltage = state.gridVoltage;
      sim.array.modules[0].shade = state.faults.panel1Shaded ? [0.8, 0.8, 0.8] : [0, 0, 0];
      sim.settings.workMode = state.hybridMode === 'SELLING FIRST' ? 'sellingFirst' : 'zeroExportToLoad';
      sim.settings.changeoverMode = state.atsMode === 'INV' ? 'inverter' : state.atsMode === 'GRID' ? 'grid' : 'auto';
      sim.loads = LOAD_DEFS.map(l => ({ ...l, on: state.switches[l.id] && state.plugged.has(l.id) }));

      const snap = sim.step(simDt);
      state.snap = snap;

      // Breakers the engine tripped are reflected on the 3D levers.
      state.switches.dcBreaker = sim.switches.dcBreaker;
      state.switches.pvBreaker = sim.switches.pvBreaker;
      state.switches.gridBreaker = sim.switches.gridBreaker;

      const e = state.elec;
      const topo = evaluateArrayTopology();
      e.topology = topo.name === 'Open Circuit' && state.arrayWires.length ? 'Custom layout' : topo.name;
      e.pvPower = snap.pv.powerW;
      e.pvVoltage = snap.pv.powerW > 0 ? snap.pv.point.v : Math.max(0, snap.pv.voc);
      e.pvCurrent = snap.pv.powerW > 0 ? snap.pv.point.i : 0;
      e.mpptState = snap.pv.state;
      e.arrayVoc = snap.pv.voc;
      e.pvUnderVolt = snap.pv.state === 'below-start';
      e.battSoc = snap.battery.soc * 100;
      e.battVoltage = snap.battery.voltage;
      e.battCurrent = -snap.battery.current; // + = charging, as on the battery display
      e.gridLive = snap.inverter.gridConnected;
      e.gridW = snap.inverter.gridW;
      e.invLive = snap.inverter.outputOn;
      e.battLow = snap.battery.lowSocLatched;
      e.bmsComms = snap.battery.bmsComms;
      const boardLive = snap.ac.dbVoltage > 0;
      e.atsSource = !boardLive ? 'OFFLINE' : snap.ac.dbFeed === 'inverter' ? 'INVERTER' : 'GRID BYPASS';
      e.boardVoltage = snap.ac.dbVoltage;
      e.loads = {};
      LOAD_DEFS.forEach(l => { e.loads[l.id] = boardLive && state.switches[l.id] && state.plugged.has(l.id) ? l.watts : 0; });
      e.loadWatts = boardLive ? Object.values(e.loads).reduce((a, b) => a + b, 0) : 0;

      // New engine events become toasts and alarm entries.
      for (; state.shownEvents < sim.events.length; state.shownEvents++) {
        const ev = sim.events[state.shownEvents];
        const f = FAULTS[ev.fault];
        if (f.severity === 'hazard' || f.severity === 'fault') sfx.short();
        else if (f.severity === 'warning') sfx.wrong();
        showToast(f.title, f.consequence);
      }
      renderAlarms(snap);
    }

    function renderAlarms(snap) {
      const box = document.getElementById('alarm-list');
      if (!box) return;
      const key = snap.active.join('|') + (snap.halted ? '#H' : '');
      if (box.dataset.key === key) return;
      box.dataset.key = key;
      box.replaceChildren();
      document.getElementById('alarm-actions').classList.toggle('hidden', snap.active.length === 0);
      document.getElementById('btn-reset-hazard').classList.toggle('hidden', !snap.halted);
      if (!snap.active.length) {
        box.innerHTML = '<div class="text-[10.5px] text-emerald-300">No active alarms.</div>';
        return;
      }
      const colours = { hazard: 'text-rose-300', fault: 'text-amber-300', warning: 'text-yellow-200', info: 'text-sky-300' };
      snap.active.forEach(id => {
        const f = FAULTS[id];
        const d = document.createElement('details');
        d.className = 'rounded-lg bg-slate-900/70 border border-slate-700/60 px-2 py-1';
        const sm = document.createElement('summary');
        sm.className = `text-[10.5px] font-semibold cursor-pointer ${colours[f.severity]}`;
        sm.textContent = `${f.severity.toUpperCase()}: ${f.title}`;
        const p1 = document.createElement('p');
        p1.className = 'text-[10.5px] text-slate-300 mt-1';
        p1.textContent = f.consequence;
        const p2 = document.createElement('p');
        p2.className = 'text-[10.5px] text-slate-400 mt-1';
        p2.textContent = `Why: ${f.explanation}`;
        const p3 = document.createElement('p');
        p3.className = 'text-[10px] text-slate-500 mt-1 italic';
        p3.textContent = f.reference;
        d.append(sm, p1, p2, p3);
        box.append(d);
      });
    }

    function stepPhysics(dt) {
      engineAccum += dt;
      if (engineAccum >= ENGINE_PERIOD) {
        runEngine(engineAccum * state.timeScale);
        engineAccum = 0;
      }
      const e = state.elec;
      const lampW = e.loads?.lamp || 0;
      const fanW = e.loads?.fan || 0;
      const fzW = e.loads?.freezer || 0;
      const running = state.snap?.inverter.state === 'running';

      // Freezer temperature follows real time (scaled), so it cools while powered.
      const targetTemp = fzW > 0 ? -18.0 : 22.0;
      state.elec.freezerTempC += (targetTemp - state.elec.freezerTempC) * Math.min(1, dt * state.timeScale / 1800);

      lampBulbMat.emissiveIntensity = lampW > 0 ? 1.8 : 0;
      lampPointLight.intensity = lampW > 0 ? 1.35 : 0;
      if (fanW > 0) {
        fanBladePivot.rotation.z += dt * 16;
        fanOscPivot.rotation.y = Math.sin(performance.now() * 0.0012) * 0.52;
      }
      if (running) deyeFanPivot.rotation.y += dt * 12;

      // Switch Lever Animations & SPD Status Flags
      ['dcBreaker', 'pvBreaker', 'gridBreaker'].forEach(k => {
        const h = switchHandles[k];
        h.targetAngle = state.switches[k] ? -0.45 : 0.45;
        h.currentAngle += (h.targetAngle - h.currentAngle) * Math.min(1, dt * 14);
        h.pivot.rotation.x = h.currentAngle;
      });
      switchHandles.pvRotary.targetAngle = state.switches.pvRotary ? 0 : Math.PI / 2;
      switchHandles.pvRotary.currentAngle += (switchHandles.pvRotary.targetAngle - switchHandles.pvRotary.currentAngle) * Math.min(1, dt * 14);
      switchHandles.pvRotary.pivot.rotation.z = switchHandles.pvRotary.currentAngle;

      deyeCoverPivot.rotation.x += ((state.deyeCoverOpen ? -1.45 : 0) - deyeCoverPivot.rotation.x) * Math.min(1, dt * 10);
      fzLidPivot.rotation.x += ((state.freezerOpen ? -1.15 : 0) - fzLidPivot.rotation.x) * Math.min(1, dt * 10);

      spdCartridges.pv.flagMat.color.setHex(state.faults.pvSpdBlown ? 0xef4444 : 0x22c55e);
      spdCartridges.pv.flagMat.emissive.setHex(state.faults.pvSpdBlown ? 0xef4444 : 0x22c55e);
      spdCartridges.ac.flagMat.color.setHex(state.faults.acSpdBlown ? 0xef4444 : 0x22c55e);
      spdCartridges.ac.flagMat.emissive.setHex(state.faults.acSpdBlown ? 0xef4444 : 0x22c55e);

      // Deye Status LEDs: PV, grid, running, alarm
      const alarm = state.faults.deyeSurgeFault || !!state.snap?.active.some(id => ['hazard', 'fault'].includes(FAULTS[id].severity));
      deyeLedMats[0].emissiveIntensity = e.pvPower > 5 ? 1.4 : 0;
      deyeLedMats[1].emissiveIntensity = e.gridLive ? 1.4 : 0;
      deyeLedMats[2].emissiveIntensity = running ? 1.4 : 0;
      deyeLedMats[3].emissiveIntensity = alarm ? 1.8 : 0;

      // Check Mystery Fault Solved
      if (state.faults.mysteryFault) {
        const mf = state.faults.mysteryFault;
        const solved = (mf === 'pvRotary' && state.switches.pvRotary) ||
                       (mf === 'dcBreaker' && state.switches.dcBreaker) ||
                       (mf === 'gridBreaker' && state.switches.gridBreaker) ||
                       (mf === 'openArray' && sim.measure('comb_p', 'comb_n', 'dc').value > 100);
        if (solved) {
          state.faults.mysteryFault = null;
          sfx.complete();
          document.getElementById('mystery-status').textContent = 'SOLVED! Great troubleshooting: system restored to normal operation.';
          showToast('Mystery Fault Solved!', 'You diagnosed and repaired the hidden system fault!');
        }
      }
    }

    /** Battery BMS OLED and freezer display: always live, whatever the inverter shows. */
    function renderSmallDisplays() {
      const e = state.elec;
      bmsCtx.fillStyle = '#04121e'; bmsCtx.fillRect(0, 0, 256, 128);
      bmsCtx.fillStyle = '#22d3ee'; bmsCtx.font = '700 22px JetBrains Mono, monospace'; bmsCtx.textAlign = 'center';
      bmsCtx.fillText(`5.12kWh ${e.battSoc.toFixed(0)}%`, 128, 46);
      bmsCtx.fillStyle = '#a7f3d0'; bmsCtx.font = '700 20px JetBrains Mono, monospace';
      bmsCtx.fillText(`${e.battVoltage.toFixed(2)}V  ${e.battCurrent >= 0 ? '+' : ''}${e.battCurrent.toFixed(1)}A`, 128, 92);
      bmsTex.needsUpdate = true;

      fzCtx.fillStyle = '#090d16'; fzCtx.fillRect(0, 0, 192, 64);
      fzCtx.fillStyle = e.freezerTempC < 0 ? '#38bdf8' : '#fbbf24';
      fzCtx.font = '800 28px JetBrains Mono, monospace'; fzCtx.textAlign = 'center';
      fzCtx.fillText(`${e.freezerTempC.toFixed(1)}°C`, 96, 42);
      fzTex.needsUpdate = true;
    }

    function renderDeyeLcd() {
      renderSmallDisplays();
      const ctx = lcdCtx;
      const e = state.elec;
      ctx.fillStyle = '#071426';
      ctx.fillRect(0, 0, 480, 300);
      const engAlarm = state.snap?.active.find(id => ['hazard', 'fault'].includes(FAULTS[id].severity));
      ctx.strokeStyle = state.faults.deyeSurgeFault || engAlarm ? '#ef4444' : '#0ea5e9';
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, 468, 288);

      if (state.faults.deyeSurgeFault) {
        ctx.fillStyle = '#ef4444';
        ctx.font = '800 32px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('ALARM: F22 SURGE DAMAGE', 240, 125);
        ctx.fillStyle = '#fde047';
        ctx.font = '600 18px Inter, sans-serif';
        ctx.fillText('Wire & earth DC/AC SPDs, then reset in Fault Lab', 240, 168);
        lcdTex.needsUpdate = true;
        return;
      }
      if (engAlarm) {
        // Fault codes are shown as text until confirmed from the Deye manual.
        const f = FAULTS[engAlarm];
        ctx.fillStyle = '#ef4444';
        ctx.font = '800 26px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(state.snap.halted ? 'SYSTEM STOPPED' : 'ALARM', 240, 80);
        ctx.fillStyle = '#fde047';
        ctx.font = '600 17px Inter, sans-serif';
        const words = f.title.split(' ');
        let line = '', y = 130;
        words.forEach(w => {
          if (ctx.measureText(line + w).width > 420) { ctx.fillText(line.trim(), 240, y); line = ''; y += 26; }
          line += w + ' ';
        });
        ctx.fillText(line.trim(), 240, y);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 14px Inter, sans-serif';
        ctx.fillText('See the alarm list for the cause', 240, 262);
        lcdTex.needsUpdate = true;
        return;
      }

      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 18px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`DEYE SUN-5K [${state.snap?.inverter.state.toUpperCase() || 'OFF'}] • PAGE ${state.deyeLcdPage + 1}/3`, 20, 34);

      if (state.deyeLcdPage === 0) {
        // 4-Node Power Flow Diagram
        const nodes = [
          { x: 115, y: 95,  t: 'SOLAR PV', v: `${Math.round(e.pvPower)}W`, c: '#fbbf24' },
          { x: 365, y: 95,  t: 'GRID',     v: e.gridLive ? `${Math.round(e.gridW || 0)}W` : 'OFF', c: '#a855f7' },
          { x: 115, y: 225, t: 'BATTERY',  v: `${e.battSoc.toFixed(0)}%`, c: '#34d399' },
          { x: 365, y: 225, t: 'HOME LOAD',v: `${Math.round(e.loadWatts)}W`, c: '#38bdf8' }
        ];
        ctx.strokeStyle = '#334155'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(115, 95); ctx.lineTo(365, 225); ctx.moveTo(365, 95); ctx.lineTo(115, 225); ctx.stroke();

        nodes.forEach(n => {
          ctx.fillStyle = '#0f172a'; ctx.strokeStyle = n.c; ctx.lineWidth = 3;
          ctx.fillRect(n.x - 78, n.y - 34, 156, 68); ctx.strokeRect(n.x - 78, n.y - 34, 156, 68);
          ctx.fillStyle = '#94a3b8'; ctx.font = '700 13px Inter, sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(n.t, n.x, n.y - 8);
          ctx.fillStyle = n.c; ctx.font = '800 22px JetBrains Mono, monospace';
          ctx.fillText(n.v, n.x, n.y + 20);
        });
      } else if (state.deyeLcdPage === 1) {
        ctx.fillStyle = '#fbbf24'; ctx.font = '700 22px JetBrains Mono, monospace';
        ctx.fillText(`ARRAY TOPOLOGY: ${e.topology}`, 24, 88);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`MPPT1 V: ${e.pvVoltage.toFixed(1)} V   I: ${e.pvCurrent.toFixed(1)} A`, 24, 136);
        ctx.fillText(`SHADE PANEL 1: ${state.faults.panel1Shaded ? '80% SHADED' : 'CLEAR SUN'}`, 24, 184);
        ctx.fillText(`IRRADIANCE: ${state.sunIrradiance} W/m²`, 24, 232);
        const mpptText = {
          'tracking': 'MPPT: TRACKING', 'curtailed': 'MPPT: CURTAILED (NO DEMAND)', 'current-limited': 'MPPT: CURRENT LIMIT',
          'below-start': 'MPPT: BELOW 125V START-UP', 'over-voltage': 'MPPT: PV OVER-VOLTAGE!', 'reverse': 'MPPT: PV REVERSED!', 'no-pv': 'MPPT: NO PV INPUT'
        }[e.mpptState] || 'MPPT: IDLE';
        ctx.fillStyle = ['tracking', 'curtailed'].includes(e.mpptState) ? '#34d399' : '#f87171';
        ctx.fillText(mpptText, 24, 272);
      } else {
        ctx.fillStyle = '#34d399'; ctx.font = '700 22px JetBrains Mono, monospace';
        ctx.fillText(`LiFePO4 5.12kWh: ${e.battVoltage.toFixed(2)}V (${e.battSoc.toFixed(1)}%)`, 24, 88);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`BATT NET: ${e.battCurrent >= 0 ? '+' : ''}${e.battCurrent.toFixed(1)} A`, 24, 136);
        ctx.fillText(`ATS OUTPUT: ${e.atsSource}`, 24, 184);
        ctx.fillText(`BMS LINK: ${e.bmsComms ? 'CAN CONNECTED' : 'OPEN'}`, 24, 232);
        ctx.fillText(`MODE: ${state.hybridMode}${e.battLow ? '  LOW BATT' : ''}`, 24, 272);
      }
      lcdTex.needsUpdate = true;

    }

    function updateMultimeter(ud) {
      const valEl = document.getElementById('mm-val');
      const modeEl = document.getElementById('mm-mode');
      const lblEl = document.getElementById('mm-label');
      lblEl.textContent = ud.label;
      if (isPlugSide(ud.id)) { modeEl.textContent = 'PLUG'; valEl.textContent = '-- V'; return; }
      let probe = autoProbe(ud.id);
      const red = STUD_CONDUCTORS[ud.id]?.[0];
      if (state.blackProbe && red) {
        const ac = ['ac', 'earth'].includes(studDomain(ud.id)) && ['ac', 'earth'].includes(studDomain(state.blackProbe.stud));
        probe = { red, black: state.blackProbe.conductor, mode: ac ? 'ac' : 'dc' };
        lblEl.textContent = `${ud.label} vs ${terminals[state.blackProbe.stud].label}`;
      }
      if (!probe) { modeEl.textContent = 'SIGNAL'; valEl.textContent = 'RJ45 DATA'; return; }
      const r = sim.measure(probe.red, probe.black, probe.mode);
      modeEl.textContent = probe.mode === 'ac' ? 'V AC' : 'V DC';
      valEl.textContent = `${r.value.toFixed(probe.mode === 'ac' ? 1 : 2)} V`;
      if (r.note) lblEl.textContent += ` (${r.note})`;
    }

    function syncProbeButton() {
      const b = document.getElementById('btn-probe');
      if (!b) return;
      b.textContent = state.pickingProbe ? 'Click a terminal...' : state.blackProbe ? 'Black probe: SET (reset)' : 'Black probe: AUTO';
    }

    const LOAD_LABELS = { lamp: 'Lamp 40W', fan: 'Fan 65W', freezer: 'Freezer 180W' };
    function syncLoadButtons() {
      Object.keys(LOAD_LABELS).forEach(k => {
        const b = document.getElementById(`q-${k}`);
        const on = state.switches[k];
        const txt = `${LOAD_LABELS[k]} ${on ? 'ON' : 'OFF'}`;
        if (b.textContent !== txt) b.textContent = txt;
        b.classList.toggle('opacity-40', !on);
        b.setAttribute('aria-pressed', String(on));
      });
    }

    function updateUI() {
      const total = REQUIRED_CONNECTIONS.length;
      const done = REQUIRED_CONNECTIONS.filter(c => hasConn(c.a, c.b)).length;
      document.getElementById('step-counter').textContent = done < total ? `Guided plan: ${done} of ${total} done` : `All ${total} guided steps done`;
      document.getElementById('step-pct').textContent = `${Math.round((done / total) * 100)}%`;
      document.getElementById('progress-bar').style.width = `${(done / total) * 100}%`;

      const next = REQUIRED_CONNECTIONS.find(c => !hasConn(c.a, c.b));
      if (state.mode === 'pro') {
        pulseRingA.visible = false; pulseRingB.visible = false;
      } else if (next) {
        document.getElementById('step-phase').textContent = next.phase;
        document.getElementById('step-title').textContent = next.title;
        document.getElementById('step-desc').textContent = next.reason;
        pulseRingA.position.copy(terminals[next.a].pos);
        pulseRingB.position.copy(terminals[next.b].pos);
        pulseRingA.visible = true; pulseRingB.visible = true;
      } else {
        pulseRingA.visible = false; pulseRingB.visible = false;
        if (!next) {
          document.getElementById('step-phase').textContent = 'Reference Build Complete';
          document.getElementById('step-title').textContent = 'Switch on and commission it';
          document.getElementById('step-desc').textContent = 'Close the breakers, turn the Deye DC switch on and press the power button. Then try the Fault Lab, rewire the canopy as 2S2P or 4P, or make a deliberate mistake and see what the engine does.';
        }
      }

      const e = state.elec;
      document.getElementById('tel-pv').textContent = `${Math.round(e.pvPower)} W`;
      document.getElementById('tel-pv-sub').textContent = `${e.pvVoltage.toFixed(1)}V / ${e.pvCurrent.toFixed(1)}A`;
      document.getElementById('tel-load').textContent = `${Math.round(e.loadWatts)} W`;
      document.getElementById('tel-batt-v').textContent = `${e.battVoltage.toFixed(2)} V`;
      document.getElementById('tel-batt-a').textContent = `${e.battCurrent >= 0 ? '+' : ''}${e.battCurrent.toFixed(1)}A • ${e.battSoc.toFixed(1)}%`;
      document.getElementById('tel-grid').textContent = !state.gridSupplyOn ? 'OUTAGE' : e.gridLive ? `${state.gridVoltage} V` : (state.switches.gridBreaker ? (state.gridVoltage < 185 || state.gridVoltage > 265 ? 'OUT OF RANGE' : 'NOT AT INVERTER') : 'OFFLINE');
      document.getElementById('tel-grid-sub').textContent = e.gridLive ? `${(e.gridW || 0) >= 0 ? 'Import' : 'Export'} ${Math.abs(Math.round(e.gridW || 0))} W` : '20A AC Breaker';
      document.getElementById('tel-load-sub').textContent = `${Math.round(e.boardVoltage || 0)}V AC • 50Hz`;
      document.getElementById('tel-ats-source').textContent = e.atsSource;
      document.getElementById('tel-soc-label').textContent = `${e.battSoc.toFixed(1)}%`;
      document.getElementById('tel-soc-bar').style.width = `${e.battSoc}%`;
      document.getElementById('tel-topology').textContent = e.pvUnderVolt ? `${e.topology.split(' ')[0]} • BELOW START` : e.topology;
      syncLoadButtons();

      const pvSpdOk = hasConn('pv_brk_out_p', 'pv_spd_p') && hasConn('pv_spd_pe', 'pe_bar_l') && !state.faults.pvSpdBlown;
      const acSpdOk = hasConn('grid_brk_out_l', 'ac_spd_l') && hasConn('ac_spd_pe', 'pe_bar_r') && !state.faults.acSpdBlown;
      document.getElementById('badge-pv-spd').className = `mono px-1.5 py-0.5 rounded border ${pvSpdOk ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' : 'bg-rose-500/20 text-rose-300 border-rose-400/40'}`;
      document.getElementById('badge-ac-spd').className = `mono px-1.5 py-0.5 rounded border ${acSpdOk ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' : 'bg-rose-500/20 text-rose-300 border-rose-400/40'}`;
    }

    // =========================================================================
    // 14. UI EVENT LISTENERS & ANIMATION LOOP
    // =========================================================================
    document.querySelectorAll('.cam-btn').forEach(btn => btn.addEventListener('click', () => flyToPreset(btn.dataset.cam)));
    document.getElementById('btn-arr-view').addEventListener('click', () => flyToPreset('canopy'));
    document.getElementById('btn-arr-4s').addEventListener('click', () => applyArrayPreset('4S'));
    document.getElementById('btn-arr-2s2p').addEventListener('click', () => applyArrayPreset('2S2P'));
    document.getElementById('btn-arr-4p').addEventListener('click', () => applyArrayPreset('4P'));
    document.getElementById('btn-arr-clear').addEventListener('click', () => applyArrayPreset('CLEAR'));

    document.getElementById('btn-autowire').addEventListener('click', autoWireAll);
    document.getElementById('btn-clear').addEventListener('click', () => { removeAllWires(); sfx.disconnect(); updateUI(); });

    document.getElementById('btn-toggle-guide').addEventListener('click', e => {
      const body = document.getElementById('guide-body');
      const hidden = body.classList.toggle('hidden');
      e.target.textContent = hidden ? 'Show' : 'Hide';
    });

    document.getElementById('mode-beginner').addEventListener('click', () => {
      state.mode = 'beginner';
      document.getElementById('mode-beginner').className = 'py-1.5 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 shadow transition';
      document.getElementById('mode-pro').className = 'py-1.5 text-xs font-semibold rounded-lg text-slate-300 hover:text-white transition';
      updateUI();
    });

    document.getElementById('mode-pro').addEventListener('click', () => {
      state.mode = 'pro';
      document.getElementById('mode-pro').className = 'py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 shadow transition';
      document.getElementById('mode-beginner').className = 'py-1.5 text-xs font-semibold rounded-lg text-slate-300 hover:text-white transition';
      document.getElementById('step-phase').textContent = 'Pro Sandbox Mode';
      document.getElementById('step-title').textContent = 'Free Wiring & Testing';
      document.getElementById('step-desc').textContent = 'Guide rings hidden. Wire it from memory, any way you like: the engine shows the real result of every connection.';
      updateUI();
    });

    document.getElementById('btn-deye-cover').addEventListener('click', e => {
      state.deyeCoverOpen = !state.deyeCoverOpen;
      e.target.textContent = `Deye Cover: ${state.deyeCoverOpen ? 'Open' : 'Closed'}`;
      sfx.select();
    });

    document.getElementById('btn-deye-page').addEventListener('click', e => {
      state.deyeLcdPage = (state.deyeLcdPage + 1) % 3;
      const names = ['1/3 Flow', '2/3 MPPT', '3/3 BMS'];
      e.target.textContent = `LCD Page: ${names[state.deyeLcdPage]}`;
      sfx.select();
    });

    document.getElementById('btn-mode-ats').addEventListener('click', e => {
      state.hybridMode = state.hybridMode === 'ZERO EXPORT' ? 'SELLING FIRST' : 'ZERO EXPORT';
      e.target.textContent = `MODE: ${state.hybridMode}`;
      sfx.select();
    });

    document.getElementById('btn-changeover-mode').addEventListener('click', e => {
      const order = ['AUTO', 'INV', 'GRID'];
      state.atsMode = order[(order.indexOf(state.atsMode) + 1) % order.length];
      e.target.textContent = `ATS: ${state.atsMode}`;
      sfx.select();
    });

    document.getElementById('irradiance-slider').addEventListener('input', e => {
      state.sunIrradiance = Number(e.target.value);
      document.getElementById('irradiance-val').textContent = `${state.sunIrradiance} W/m²`;
    });

    ['lamp', 'fan', 'freezer'].forEach(k => {
      document.getElementById(`q-${k}`).addEventListener('click', () => {
        state.switches[k] = !state.switches[k];
        sfx.select();
        syncLoadButtons();
      });
    });

    document.getElementById('btn-sound').addEventListener('click', e => {
      state.soundOn = !state.soundOn;
      e.target.textContent = `Sound: ${state.soundOn ? 'ON' : 'OFF'}`;
    });

    // Fault Lab Controls
    document.getElementById('btn-fault-lab').addEventListener('click', () => {
      document.getElementById('fault-panel').classList.toggle('hidden');
    });
    document.getElementById('btn-close-fault').addEventListener('click', () => {
      document.getElementById('fault-panel').classList.add('hidden');
    });

    document.getElementById('btn-fault-shade').addEventListener('click', e => {
      state.faults.panel1Shaded = !state.faults.panel1Shaded;
      shadeCoverMesh.visible = state.faults.panel1Shaded;
      e.target.textContent = state.faults.panel1Shaded ? 'SHADED' : 'OFF';
      e.target.className = state.faults.panel1Shaded
        ? 'px-2.5 py-1 rounded-lg text-[10px] font-bold bg-amber-500 text-slate-950 transition'
        : 'px-2.5 py-1 rounded-lg text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-600 transition';
      sfx.select();
    });

    document.getElementById('btn-fault-surge').addEventListener('click', () => {
      const pvProtected = hasConn('pv_brk_out_p', 'pv_spd_p') && hasConn('pv_spd_pe', 'pe_bar_l') && !state.faults.pvSpdBlown;
      const acProtected = hasConn('grid_brk_out_l', 'ac_spd_l') && hasConn('ac_spd_pe', 'pe_bar_r') && !state.faults.acSpdBlown;
      if (pvProtected && acProtected) {
        state.faults.pvSpdBlown = true;
        state.faults.acSpdBlown = true;
        sfx.short();
        showToast('Surge Clamped by SPDs!', 'DC & AC SPDs absorbed the lightning surge and turned RED—Deye inverter saved!');
      } else {
        state.faults.deyeSurgeFault = true;
        sfx.short();
        showToast('Unprotected Surge Damage!', 'Missing or blown SPD caused Deye F22 Surge Alarm!');
      }
    });

    document.getElementById('btn-repair-spd').addEventListener('click', () => {
      state.faults.pvSpdBlown = false;
      state.faults.acSpdBlown = false;
      state.faults.deyeSurgeFault = false;
      sfx.connect();
      showToast('SPDs & Inverter Reset', 'All SPD cartridges restored to GREEN.');
    });

    document.getElementById('grid-volt-slider').addEventListener('input', e => {
      state.gridVoltage = Number(e.target.value);
      document.getElementById('grid-volt-val').textContent = `${state.gridVoltage} V`;
    });

    document.getElementById('btn-mystery-fault').addEventListener('click', () => {
      if (!REQUIRED_CONNECTIONS.every(c => hasConn(c.a, c.b))) autoWireAll();
      const pool = ['pvRotary', 'dcBreaker', 'gridBreaker', 'openArray'];
      const pick = pool[Math.floor(Math.random() * pool.length)];
      state.faults.mysteryFault = pick;
      if (pick === 'pvRotary') state.switches.pvRotary = false;
      if (pick === 'dcBreaker') state.switches.dcBreaker = false;
      if (pick === 'gridBreaker') state.switches.gridBreaker = false;
      if (pick === 'openArray') applyArrayPreset('CLEAR');
      pushSwitchesToEngine();
      sfx.wrong();
      document.getElementById('mystery-status').textContent = 'ACTIVE MYSTERY FAULT: Inspect switches, breakers, and under-canopy array wiring!';
      showToast('Mystery Fault Injected!', 'Use telemetry & multimeter to find and fix the hidden issue.');
    });

    document.getElementById('btn-probe').addEventListener('click', () => {
      if (state.blackProbe || state.pickingProbe) { state.blackProbe = null; state.pickingProbe = false; }
      else state.pickingProbe = true;
      syncProbeButton();
      sfx.select();
    });
    document.getElementById('btn-outage').addEventListener('click', e => {
      state.gridSupplyOn = !state.gridSupplyOn;
      e.target.textContent = state.gridSupplyOn ? 'Supply ON' : 'OUTAGE';
      e.target.className = state.gridSupplyOn
        ? 'px-2.5 py-1 rounded-lg text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-600 transition'
        : 'px-2.5 py-1 rounded-lg text-[10px] font-bold bg-rose-500 text-slate-950 transition';
      sfx.select();
    });
    const SPEEDS = [1, 60, 600];
    document.getElementById('btn-speed').addEventListener('click', e => {
      state.timeScale = SPEEDS[(SPEEDS.indexOf(state.timeScale) + 1) % SPEEDS.length];
      e.target.textContent = `Time: ${state.timeScale}×`;
      sfx.select();
    });
    document.getElementById('btn-ack').addEventListener('click', () => {
      sim.acknowledge();
      sfx.select();
      showToast('Alarms Acknowledged', 'Faults clear if their cause is gone. Tripped breakers must be closed again by hand.');
    });
    document.getElementById('btn-reset-hazard').addEventListener('click', () => {
      sim.resetScenario();
      sfx.select();
      showToast('Simulation Restarted', 'Remove the dangerous wire first, or it will happen again.');
    });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    const clock = new THREE.Clock();
    let uiTick = 0;

    function animate() {
      requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const now = performance.now() * 0.004;

      if (camLerp) {
        camera.position.lerp(camLerp.pos, Math.min(1, dt * 5));
        controls.target.lerp(camLerp.target, Math.min(1, dt * 5));
        if (camera.position.distanceTo(camLerp.pos) < 0.03) camLerp = null;
      }

      clouds.forEach(c => {
        c.position.x += dt * 0.35;
        if (c.position.x > 55) c.position.x = -55;
      });

      [pulseRingA, pulseRingB, selectRing].forEach(r => {
        if (r.visible) {
          r.lookAt(camera.position);
          const s = 1 + Math.sin(now * 2) * 0.18;
          r.scale.setScalar(s);
        }
      });

      stepPhysics(dt);

      // Animate Live Power Flow Pulses along Active Wires
      flowPulses.forEach(p => {
        let active = false;
        const spd = p.role && p.role.includes('spd');
        if (p.domain === 'pv' && !spd && state.elec.pvPower > 5) active = true;
        else if (p.domain === 'battery' && Math.abs(state.elec.battCurrent) > 0.2) active = true;
        else if (p.domain === 'ac' && !spd && (state.elec.loadWatts > 0 || Math.abs(state.elec.gridW || 0) > 5)) active = true;

        p.pulse.visible = active;
        if (active) {
          p.t = (p.t + dt * 0.65) % 1;
          p.pulse.position.copy(p.curve.getPointAt(p.t));
        }
      });

      uiTick += dt;
      if (uiTick >= 0.1) {
        uiTick = 0;
        renderDeyeLcd();
        updateUI();
      }

      controls.update();
      renderer.render(scene, camera);
    }

    // Hook for scripted checks and a future keyboard wiring panel: click a terminal by id.
    window.scene3d = {
      clickTerminal: id => handleTerminalClick(terminals[id].hitbox.userData),
      hover: id => updateMultimeter(terminals[id].hitbox.userData),
      state,
    };

    syncEngineWires();
    pushSwitchesToEngine();
    runEngine(0.25);
    updateUI();
    renderDeyeLcd();
    animate();
