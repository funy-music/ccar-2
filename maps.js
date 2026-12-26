// Map catalog for the Three.js driving game (shares textures passed from main.js)
export function createMapsData(THREE, ROAD_Y, getGroundHeightAt, providedTex = null) {
  const tex = providedTex;
  if (!tex) {
    throw new Error('createMapsData requires gameTex to be passed from main.js');
  }

  const rampTrimMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const trimGeo = new THREE.BoxGeometry(0.28, 0.16, 1);
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);

  const coneGeo = new THREE.ConeGeometry(0.28, 0.78, 8);
  const coneMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  const coneBaseGeo = new THREE.BoxGeometry(0.62, 0.06, 0.62);
  const coneBaseMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });

  const barrierMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    map: tex.metalRibTex
  });
  const concreteMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    map: tex.metalRibTex
  });
  const hazardMovingMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    map: tex.metalRibTex,
    roughness: 0.65
  });

  const buildingMatPool = [0.56, 0.58, 0.6, 0.62, 0.64].map(
    (hue) =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(hue, 0.28, 0.58),
        map: tex.metalRibTex,
        roughness: 0.78
      })
  );

  const barrelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.92, 10);
  const sharedPlaneGeo = new THREE.PlaneGeometry(1, 1);

  function computeProjectedHalfExtents(w, d, yaw, padW = 0, padD = 0) {
    const cosY = Math.abs(Math.cos(yaw));
    const sinY = Math.abs(Math.sin(yaw));
    return {
      halfW: (w / 2) * cosY + (d / 2) * sinY + padW,
      halfD: (w / 2) * sinY + (d / 2) * cosY + padD
    };
  }

  function disposeMapGroup(mapGroup, extraMaterials = []) {
    if (!mapGroup) return;
    const disposedGeos = new Set();
    const disposedMats = new Set(extraMaterials);

    mapGroup.traverse((obj) => {
      if (!obj.isMesh) return;
      if (
        obj.geometry &&
        obj.geometry !== trimGeo &&
        obj.geometry !== boxGeo &&
        obj.geometry !== coneGeo &&
        obj.geometry !== coneBaseGeo &&
        obj.geometry !== barrelGeo &&
        obj.geometry !== sharedPlaneGeo &&
        !disposedGeos.has(obj.geometry)
      ) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (
            m &&
            m !== rampTrimMat &&
            m !== coneMat &&
            m !== coneBaseMat &&
            m !== barrierMat &&
            m !== concreteMat &&
            m !== hazardMovingMat &&
            !buildingMatPool.includes(m) &&
            !disposedMats.has(m)
          ) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    });

    for (const m of extraMaterials) {
      if (m && typeof m.dispose === 'function') {
        m.dispose();
      }
    }
  }

  function buildEmptyMapState(
    bgHex,
    fogNear,
    fogFar,
    groundTex,
    rampTex,
    barrelTex,
    spawn
  ) {
    const mapGroup = new THREE.Group();
    const ramps = [];
    const cones = [];
    const barrels = [];
    const obstacles = [];

    const rampMat = new THREE.MeshBasicMaterial({ map: rampTex });
    const barrelMat = new THREE.MeshBasicMaterial({ map: barrelTex });
    const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 });
    const gridMat = new THREE.LineBasicMaterial({ color: 0x2e5e41 });

    const ground = new THREE.Mesh(sharedPlaneGeo, groundMat);
    ground.scale.set(1000, 1000, 1);
    ground.rotation.x = -Math.PI / 2;
    mapGroup.add(ground);

    const grid = new THREE.GridHelper(1000, 80, 0x264e36, 0x2e5e41);
    grid.position.y = 0.02;
    mapGroup.add(grid);

    function addJumpRampZ(x, zStart, zEnd, width, height) {
      const length = Math.abs(zEnd - zStart);
      const centerZ = (zStart + zEnd) * 0.5;
      const sign = zEnd < zStart ? 1 : -1;
      const pitchX = sign * Math.atan2(height, length);
      const slopeLen = Math.hypot(length, height);

      const grp = new THREE.Group();
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.36, slopeLen),
        rampMat
      );
      deck.position.set(0, height * 0.5 - 0.14, 0);
      deck.rotation.x = pitchX;
      grp.add(deck);

      const leftTrim = new THREE.Mesh(trimGeo, rampTrimMat);
      leftTrim.scale.set(1, 1, slopeLen);
      leftTrim.position.set(-width * 0.5 + 0.14, height * 0.5 + 0.04, 0);
      leftTrim.rotation.x = pitchX;

      const rightTrim = new THREE.Mesh(trimGeo, rampTrimMat);
      rightTrim.scale.set(1, 1, slopeLen);
      rightTrim.position.set(width * 0.5 - 0.14, height * 0.5 + 0.04, 0);
      rightTrim.rotation.x = pitchX;

      const lip = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.25, 0.35),
        rampTrimMat
      );
      lip.position.set(0, height - 0.08, zEnd - centerZ);

      grp.add(leftTrim, rightTrim, lip);
      grp.position.set(x, ROAD_Y, centerZ);
      mapGroup.add(grp);

      ramps.push({
        minX: x - width * 0.5,
        maxX: x + width * 0.5,
        zStart,
        zEnd,
        height
      });
    }

    function addConeList(coords) {
      for (let i = 0; i < coords.length; i++) {
        const [cx, cz] = coords[i];
        const coneGroup = new THREE.Group();
        const baseMesh = new THREE.Mesh(coneBaseGeo, coneBaseMat);
        baseMesh.position.y = 0.03;
        const topMesh = new THREE.Mesh(coneGeo, coneMat);
        topMesh.position.y = 0.42;
        coneGroup.add(baseMesh, topMesh);
        coneGroup.position.set(cx, getGroundHeightAt(cx, cz, ramps), cz);
        mapGroup.add(coneGroup);

        cones.push({
          group: coneGroup,
          homeX: cx,
          homeZ: cz,
          vx: 0,
          vz: 0,
          rotSpeed: 0
        });
      }
    }

    function addBarrelList(coords) {
      for (let i = 0; i < coords.length; i++) {
        const [bx, bz] = coords[i];
        const hGround = getGroundHeightAt(bx, bz, ramps);
        const bMesh = new THREE.Mesh(barrelGeo, barrelMat);
        bMesh.position.set(bx, hGround + 0.46, bz);
        mapGroup.add(bMesh);

        barrels.push({
          mesh: bMesh,
          homeX: bx,
          homeZ: bz,
          vx: 0,
          vz: 0,
          rotSpeed: 0
        });
      }
    }

    function addBoxObstacle(x, z, w, h, d, mat, padW = 1.1, padD = 1.9, yaw = 0) {
      const hGround = getGroundHeightAt(x, z, ramps);
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.scale.set(w, h, d);
      mesh.position.set(x, h / 2 + hGround, z);
      mesh.rotation.y = yaw;
      mapGroup.add(mesh);

      const ext = computeProjectedHalfExtents(w, d, yaw, padW, padD);

      obstacles.push({
        mesh,
        x,
        z,
        baseX: x,
        baseY: h / 2 + hGround,
        baseZ: z,
        w,
        d,
        padW,
        padD,
        yaw,
        topY: hGround + h,
        halfW: ext.halfW,
        halfD: ext.halfD,
        vx: 0,
        vz: 0,
        isMoving: false
      });
    }

    function addMovingBoxObstacle({
      x,
      z,
      w,
      h,
      d,
      mat = hazardMovingMat,
      padW = 0.85,
      padD = 1.45,
      yaw = 0,
      moveType = 'x',
      amplitude = 8,
      speed = 1.6,
      phase = 0,
      spinSpeed = 1.4
    }) {
      const hGround = getGroundHeightAt(x, z, ramps);
      const baseY = h / 2 + hGround;
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.scale.set(w, h, d);
      mesh.position.set(x, baseY, z);
      mesh.rotation.y = yaw;
      mapGroup.add(mesh);

      const ext = computeProjectedHalfExtents(w, d, yaw, padW, padD);

      obstacles.push({
        mesh,
        x,
        z,
        baseX: x,
        baseY,
        baseZ: z,
        w,
        d,
        padW,
        padD,
        yaw,
        topY: hGround + h,
        halfW: ext.halfW,
        halfD: ext.halfD,
        vx: 0,
        vz: 0,
        isMoving: true,
        moveType,
        amplitude,
        speed,
        phase,
        spinSpeed,
        computeExtents: (currentYaw) =>
          computeProjectedHalfExtents(w, d, currentYaw, padW, padD)
      });
    }

    return {
      bgHex,
      fogNear,
      fogFar,
      spawn,
      mapGroup,
      ramps,
      cones,
      barrels,
      obstacles,
      addJumpRampZ,
      addConeList,
      addBarrelList,
      addBoxObstacle,
      addMovingBoxObstacle,
      dispose: () => disposeMapGroup(mapGroup, [rampMat, barrelMat, groundMat, gridMat])
    };
  }

  // MAP 1: Highway & Drift Pad
  function buildCityDriftMap() {
    const m = buildEmptyMapState(
      0x87ceeb,
      75,
      290,
      tex.map1GroundTex,
      tex.map1RampTex,
      tex.map1BarrelTex,
      { x: 0, y: 0, z: 25, heading: Math.PI }
    );

    const roadMat = new THREE.MeshStandardMaterial({ map: tex.map1RoadTex, roughness: 0.92 });
    const road = new THREE.Mesh(sharedPlaneGeo, roadMat);
    road.scale.set(18, 800, 1);
    road.rotation.x = -Math.PI / 2;
    road.position.y = ROAD_Y;
    m.mapGroup.add(road);

    const padMat = new THREE.MeshStandardMaterial({ map: tex.map1PadTex, roughness: 0.9 });
    const driftPad = new THREE.Mesh(sharedPlaneGeo, padMat);
    driftPad.scale.set(92, 140, 1);
    driftPad.rotation.x = -Math.PI / 2;
    driftPad.position.set(56, ROAD_Y + 0.005, 0);
    m.mapGroup.add(driftPad);

    const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    for (let z = -380; z <= 380; z += 16) {
      const line = new THREE.Mesh(sharedPlaneGeo, lineMat);
      line.scale.set(0.4, 7, 1);
      line.rotation.x = -Math.PI / 2;
      line.position.set(0, ROAD_Y + 0.02, z);
      m.mapGroup.add(line);
    }

    m.addJumpRampZ(0, -32, -48, 12, 3.4);
    m.addJumpRampZ(0, -110, -94, 12, 3.4);
    m.addJumpRampZ(56, -34, -48, 11, 2.8);
    m.addJumpRampZ(56, 34, 48, 11, 2.8);

    m.addConeList([
      [56, -20], [56, 20], [36, -20], [76, -20],
      [36, 20], [76, 20], [44, 0], [68, 0],
      [14, -22], [24, -22], [14, 22], [24, 22]
    ]);

    m.addBarrelList([
      [2.5, -180], [-2.8, 130], [48, -10], [64, 10], [56, 0]
    ]);

    const rigidBarriers = [
      { x: -3.2, z: -155, w: 3.2, h: 1.0, d: 1.2, mat: barrierMat },
      { x: 3.4, z: -205, w: 3.2, h: 1.0, d: 1.2, mat: barrierMat },
      { x: 2.8, z: 95, w: 3.2, h: 1.0, d: 1.2, mat: barrierMat },
      { x: -3.4, z: 165, w: 3.6, h: 1.1, d: 1.3, mat: concreteMat },
      { x: 98, z: -28, w: 1.4, h: 1.1, d: 7.0, mat: concreteMat },
      { x: 98, z: 28, w: 1.4, h: 1.1, d: 7.0, mat: concreteMat }
    ];
    for (const b of rigidBarriers) {
      m.addBoxObstacle(b.x, b.z, b.w, b.h, b.d, b.mat);
    }

    for (let i = 0; i < 45; i++) {
      const side = Math.random() > 0.5 ? 1 : -1;
      const x = side * (16 + Math.random() * 130);
      const z = (Math.random() - 0.5) * 650;
      if (x > 8 && x < 105 && Math.abs(z) < 85) continue;
      const w = 4 + Math.random() * 8;
      const h = 5 + Math.random() * 20;
      const depth = 4 + Math.random() * 8;
      const mat = buildingMatPool[i % buildingMatPool.length];
      m.addBoxObstacle(x, z, w, h, depth, mat, 1.2, 2.2);
    }

    const prevDispose = m.dispose;
    m.dispose = () => prevDispose([roadMat, padMat, lineMat]);
    return m;
  }

  // MAP 2: Stunt Ramp Arena
  function buildStuntArenaMap() {
    const m = buildEmptyMapState(
      0x7dd3fc,
      85,
      320,
      tex.map2GroundTex,
      tex.map2RampTex,
      tex.map2BarrelTex,
      { x: 0, y: 0, z: 65, heading: Math.PI }
    );

    const floorMat = new THREE.MeshStandardMaterial({ map: tex.map2FloorTex, roughness: 0.88 });
    const arenaFloor = new THREE.Mesh(sharedPlaneGeo, floorMat);
    arenaFloor.scale.set(160, 260, 1);
    arenaFloor.rotation.x = -Math.PI / 2;
    arenaFloor.position.set(0, ROAD_Y, 0);
    m.mapGroup.add(arenaFloor);

    m.addJumpRampZ(-26, 30, 10, 12, 3.2);
    m.addJumpRampZ(-26, -35, -55, 12, 4.2);

    m.addJumpRampZ(0, 25, 4, 14, 3.8);
    m.addJumpRampZ(0, -40, -62, 14, 4.6);

    m.addJumpRampZ(26, 30, 10, 12, 3.2);
    m.addJumpRampZ(26, -35, -55, 12, 4.2);

    const slalomCones = [];
    for (let z = 45; z >= -20; z -= 10) {
      slalomCones.push([-12, z], [12, z - 5]);
    }
    m.addConeList(slalomCones);

    m.addBarrelList([
      [-26, -4], [0, -10], [26, -4], [-10, 52], [10, 52]
    ]);

    m.addBoxObstacle(0, -125, 160, 4, 3, concreteMat);
    m.addBoxObstacle(0, 125, 160, 4, 3, concreteMat);
    m.addBoxObstacle(-78, 0, 3, 4, 250, concreteMat);
    m.addBoxObstacle(78, 0, 3, 4, 250, concreteMat);

    const prevDispose = m.dispose;
    m.dispose = () => prevDispose([floorMat]);
    return m;
  }

  // MAP 3: Industrial Barrel Yard
  function buildIndustrialYardMap() {
    const m = buildEmptyMapState(
      0xfde68a,
      70,
      260,
      tex.map3GroundTex,
      tex.map1RampTex,
      tex.map3BarrelTex,
      { x: -35, y: 0, z: 45, heading: Math.PI }
    );

    const yardMat = new THREE.MeshStandardMaterial({ map: tex.map3YardTex, roughness: 0.94 });
    const yard = new THREE.Mesh(sharedPlaneGeo, yardMat);
    yard.scale.set(150, 220, 1);
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(0, ROAD_Y, 0);
    m.mapGroup.add(yard);

    m.addJumpRampZ(-35, 10, -8, 12, 3.0);
    m.addJumpRampZ(35, -10, 8, 12, 3.0);

    const yardBarrels = [];
    for (let row = -2; row <= 2; row++) {
      for (let col = -2; col <= 2; col++) {
        yardBarrels.push([col * 3.2, row * 3.2]);
      }
    }
    m.addBarrelList(yardBarrels);

    m.addConeList([
      [-20, 25], [-12, 25], [-4, 25], [4, 25], [12, 25], [20, 25],
      [-20, -25], [-12, -25], [-4, -25], [4, -25], [12, -25], [20, -25]
    ]);

    const containerMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      map: tex.metalRibTex,
      roughness: 0.7
    });
    m.addBoxObstacle(-15, -5, 10, 4.5, 4.5, containerMat, 1.2, 2.0);
    m.addBoxObstacle(15, 5, 10, 4.5, 4.5, containerMat, 1.2, 2.0);
    m.addBoxObstacle(0, -55, 22, 6, 6, containerMat, 1.2, 2.0);

    const prevDispose = m.dispose;
    m.dispose = () => prevDispose([yardMat, containerMat]);
    return m;
  }

  // MAP 4: Neon Night Track
  function buildNeonTrackMap() {
    const m = buildEmptyMapState(
      0x0b1120,
      65,
      250,
      tex.map4GroundTex,
      tex.map4RampTex,
      tex.map2BarrelTex,
      { x: 0, y: 0, z: 75, heading: Math.PI }
    );

    const neonFloorMat = new THREE.MeshStandardMaterial({ map: tex.map4FloorTex, roughness: 0.82 });
    const neonFloor = new THREE.Mesh(sharedPlaneGeo, neonFloorMat);
    neonFloor.scale.set(150, 260, 1);
    neonFloor.rotation.x = -Math.PI / 2;
    neonFloor.position.set(0, ROAD_Y, 0);
    m.mapGroup.add(neonFloor);

    m.addJumpRampZ(-32, 35, 12, 12, 3.8);
    m.addJumpRampZ(32, 35, 12, 12, 3.8);
    m.addJumpRampZ(0, -18, -42, 15, 4.8);

    const neonCones = [];
    for (let z = 55; z >= -5; z -= 12) {
      neonCones.push([-14, z], [14, z]);
    }
    m.addConeList(neonCones);

    m.addBarrelList([
      [-32, -8], [32, -8], [-18, 22], [18, 22], [0, 32]
    ]);

    m.addBoxObstacle(-48, 0, 4, 5, 140, concreteMat);
    m.addBoxObstacle(48, 0, 4, 5, 140, concreteMat);
    m.addBoxObstacle(0, -110, 110, 5, 4, concreteMat);
    m.addBoxObstacle(0, 110, 110, 5, 4, concreteMat);

    const prevDispose = m.dispose;
    m.dispose = () => prevDispose([neonFloorMat]);
    return m;
  }

  // MAP 5: Slalom Challenge
  function buildSlalomChallengeMap() {
    const m = buildEmptyMapState(
      0x93c5fd,
      80,
      280,
      tex.map5GroundTex,
      tex.map1RampTex,
      tex.map3BarrelTex,
      { x: 0, y: 0, z: 80, heading: Math.PI }
    );

    const slalomFloorMat = new THREE.MeshStandardMaterial({ map: tex.map5FloorTex, roughness: 0.9 });
    const slalomFloor = new THREE.Mesh(sharedPlaneGeo, slalomFloorMat);
    slalomFloor.scale.set(140, 240, 1);
    slalomFloor.rotation.x = -Math.PI / 2;
    slalomFloor.position.set(0, ROAD_Y, 0);
    m.mapGroup.add(slalomFloor);

    m.addJumpRampZ(-22, 20, 2, 11, 3.0);
    m.addJumpRampZ(22, -10, -28, 11, 3.5);
    m.addJumpRampZ(0, -45, -65, 13, 4.2);

    const zigCones = [];
    for (let z = 60; z >= 25; z -= 9) {
      zigCones.push([-8, z], [8, z - 4.5]);
    }
    m.addConeList(zigCones);

    m.addBarrelList([
      [-22, -14], [22, 8], [0, 12], [-12, -35], [12, -35]
    ]);

    m.addBoxObstacle(-10, -5, 12, 2.2, 2.0, barrierMat);
    m.addBoxObstacle(12, -22, 12, 2.2, 2.0, barrierMat);
    m.addBoxObstacle(0, -95, 130, 4, 3, concreteMat);
    m.addBoxObstacle(0, 105, 130, 4, 3, concreteMat);

    const prevDispose = m.dispose;
    m.dispose = () => prevDispose([slalomFloorMat]);
    return m;
  }

  // MAP 6: Moving Hazard Gauntlet (Chướng ngại vật di chuyển)
  function buildMovingHazardMap() {
    const m = buildEmptyMapState(
      0xbae6fd,
      80,
      300,
      tex.map5GroundTex,
      tex.map2RampTex,
      tex.map2BarrelTex,
      { x: 0, y: 0, z: 85, heading: Math.PI }
    );

    const trackMat = new THREE.MeshStandardMaterial({ map: tex.map2FloorTex, roughness: 0.85 });
    const trackFloor = new THREE.Mesh(sharedPlaneGeo, trackMat);
    trackFloor.scale.set(140, 260, 1);
    trackFloor.rotation.x = -Math.PI / 2;
    trackFloor.position.set(0, ROAD_Y, 0);
    m.mapGroup.add(trackFloor);

    m.addJumpRampZ(-22, 12, -8, 12, 3.4);
    m.addJumpRampZ(22, -28, -48, 12, 4.0);

    m.addMovingBoxObstacle({
      x: 0,
      z: 45,
      w: 10,
      h: 2.2,
      d: 3.0,
      moveType: 'x',
      amplitude: 20,
      speed: 1.75,
      phase: 0
    });

    m.addMovingBoxObstacle({
      x: 0,
      z: 15,
      w: 10,
      h: 2.2,
      d: 3.0,
      moveType: 'x',
      amplitude: 20,
      speed: 1.75,
      phase: Math.PI
    });

    m.addMovingBoxObstacle({
      x: 16,
      z: -10,
      w: 4.5,
      h: 2.4,
      d: 7.5,
      moveType: 'z',
      amplitude: 14,
      speed: 1.6,
      phase: 0.7
    });

    m.addMovingBoxObstacle({
      x: -18,
      z: -35,
      w: 14,
      h: 2.0,
      d: 2.2,
      moveType: 'spin',
      spinSpeed: 1.25,
      phase: 0
    });

    m.addConeList([
      [-12, 62], [12, 62], [-12, 30], [12, 30], [0, -18], [0, -58]
    ]);
    m.addBarrelList([
      [-22, -16], [22, 4], [0, -25]
    ]);

    m.addBoxObstacle(0, -120, 140, 4, 3, concreteMat);
    m.addBoxObstacle(0, 120, 140, 4, 3, concreteMat);
    m.addBoxObstacle(-68, 0, 3, 4, 240, concreteMat);
    m.addBoxObstacle(68, 0, 3, 4, 240, concreteMat);

    const prevDispose = m.dispose;
    m.dispose = () => prevDispose([trackMat]);
    return m;
  }

  function buildCustomMapFromData(def) {
    const sp = def.spawn || { x: 0, y: 0, z: 32, heading: Math.PI };

    const groundMap = {
      map1GroundTex: { tex: tex.map1GroundTex, bgHex: 0x87ceeb },
      map2GroundTex: { tex: tex.map2GroundTex, bgHex: 0x7dd3fc },
      map3GroundTex: { tex: tex.map3GroundTex, bgHex: 0xfde68a },
      map4GroundTex: { tex: tex.map4GroundTex, bgHex: 0x0b1120 },
      map5GroundTex: { tex: tex.map5GroundTex, bgHex: 0x93c5fd },
      map1PadTex: { tex: tex.map1PadTex, bgHex: 0x1e293b }
    };
    const chosen = groundMap[def.groundKey] || groundMap.map1GroundTex;

    const m = buildEmptyMapState(
      chosen.bgHex,
      80,
      280,
      chosen.tex,
      tex.map1RampTex,
      tex.map1BarrelTex,
      sp
    );

    const items = Array.isArray(def.items) ? def.items : [];

    function createRampMesh(width, height, length, mat) {
      const hw = width / 2;
      const hl = length / 2;

      const positions = new Float32Array([
        -hw, 0,  hl,   hw, 0,  hl,   hw, height, -hl,
        -hw, 0,  hl,   hw, height, -hl,  -hw, height, -hl,

         hw, 0,  hl,   hw, 0, -hl,   hw, height, -hl,

        -hw, 0,  hl,  -hw, height, -hl, -hw, 0, -hl,

        -hw, 0, -hl,  -hw, height, -hl,  hw, height, -hl,
        -hw, 0, -hl,   hw, height, -hl,  hw, 0, -hl,

        -hw, 0, -hl,   hw, 0, -hl,   hw, 0,  hl,
        -hw, 0, -hl,   hw, 0,  hl,  -hw, 0,  hl
      ]);

      const uvs = new Float32Array([
        0, 0,  1, 0,  1, 1,
        0, 0,  1, 1,  0, 1,

        0, 0,  1, 0,  1, 1,

        0, 0,  1, 1,  1, 0,

        0, 0,  0, 1,  1, 1,
        0, 0,  1, 1,  1, 0,

        0, 0,  1, 0,  1, 1,
        0, 0,  1, 1,  0, 1
      ]);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = ROAD_Y;
      return mesh;
    }

    const customRampMat = new THREE.MeshStandardMaterial({
      map: tex.map1RampTex || null,
      color: 0xffffff,
      roughness: 0.75,
      side: THREE.DoubleSide
    });

    const customBoxMat = new THREE.MeshStandardMaterial({
      map: tex.metalRibTex || null,
      color: 0x64748b,
      roughness: 0.78
    });

    const customConeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 });
    const customBarrelMat = new THREE.MeshStandardMaterial({
      map: tex.map1BarrelTex,
      roughness: 0.65
    });

    for (const it of items) {
      const x = Number(it.x) || 0;
      const yOffset = Math.max(0, Number(it.y) || 0);
      const z = Number(it.z) || 0;
      const yaw = Number(it.yaw) || 0;
      const sx = 1;
      const sy = 1;
      const sz = 1;
      const baseY = ROAD_Y + yOffset;

      if (it.type === 'ramp') {
        const baseW = 10 * sx;
        const baseH = 3.2 * sy;
        const baseL = 14 * sz;

        const rampMesh = createRampMesh(baseW, baseH, baseL, customRampMat);
        rampMesh.position.set(x, baseY, z);
        rampMesh.rotation.y = yaw;
        m.mapGroup.add(rampMesh);

        const deg = (((yaw * 180) / Math.PI) % 360 + 360) % 360;
        const rot90 = (Math.round(deg / 90) * 90) % 360;

        if (rot90 === 90) {
          m.ramps.push({
            minX: z - baseW * 0.5,
            maxX: z + baseW * 0.5,
            zStart: x + baseL * 0.5,
            zEnd: x - baseL * 0.5,
            height: yOffset + baseH,
            axisX: true
          });
        } else if (rot90 === 180) {
          m.ramps.push({
            minX: x - baseW * 0.5,
            maxX: x + baseW * 0.5,
            zStart: z - baseL * 0.5,
            zEnd: z + baseL * 0.5,
            height: yOffset + baseH
          });
        } else if (rot90 === 270) {
          m.ramps.push({
            minX: z - baseW * 0.5,
            maxX: z + baseW * 0.5,
            zStart: x - baseL * 0.5,
            zEnd: x + baseL * 0.5,
            height: yOffset + baseH,
            axisX: true
          });
        } else {
          m.ramps.push({
            minX: x - baseW * 0.5,
            maxX: x + baseW * 0.5,
            zStart: z + baseL * 0.5,
            zEnd: z - baseL * 0.5,
            height: yOffset + baseH
          });
        }
      } else if (it.type === 'box') {
        const w = 6 * sx;
        const h = 3.2 * sy;
        const d = 5 * sz;
        const moveCfg = it.move && it.move.type && it.move.type !== 'none' ? it.move : null;

        const boxMesh = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, d),
          moveCfg ? hazardMovingMat : customBoxMat
        );
        boxMesh.position.set(x, baseY + h / 2, z);
        boxMesh.rotation.y = yaw;
        m.mapGroup.add(boxMesh);

        const ext = computeProjectedHalfExtents(w, d, yaw, 0, 0);

        m.obstacles.push({
          mesh: boxMesh,
          x,
          z,
          baseX: x,
          baseY: baseY + h / 2,
          baseZ: z,
          w,
          d,
          padW: 0,
          padD: 0,
          yaw,
          halfW: ext.halfW,
          halfD: ext.halfD,
          topY: baseY + h,
          isPlatform: !moveCfg,
          vx: 0,
          vz: 0,
          isMoving: Boolean(moveCfg),
          moveType: moveCfg ? moveCfg.type : 'none',
          amplitude: moveCfg ? Number(moveCfg.amplitude) || 8 : 0,
          speed: moveCfg ? Number(moveCfg.speed) || 1.6 : 0,
          phase: moveCfg ? Number(moveCfg.phase) || 0 : 0,
          spinSpeed: moveCfg ? Number(moveCfg.spinSpeed) || 1.3 : 0,
          computeExtents: (currentYaw) =>
            computeProjectedHalfExtents(w, d, currentYaw, 0, 0)
        });
      } else if (it.type === 'cone') {
        const coneGroup = new THREE.Group();
        const coneMesh = new THREE.Mesh(
          new THREE.ConeGeometry(0.36 * sx, 0.92 * sy, 12),
          customConeMat
        );
        coneMesh.position.y = 0.46 * sy;
        coneGroup.add(coneMesh);
        coneGroup.rotation.y = yaw;
        coneGroup.scale.set(1, 1, sz);
        const gy = Math.max(baseY, getGroundHeightAt(x, z, m.ramps));
        coneGroup.position.set(x, gy, z);
        m.mapGroup.add(coneGroup);

        m.cones.push({
          group: coneGroup,
          homeX: x,
          homeZ: z,
          vx: 0,
          vz: 0,
          rotSpeed: 0
        });
      } else if (it.type === 'barrel') {
        const radius = 0.44 * Math.max(sx, sz);
        const height = 0.96 * sy;
        const barrelMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, height, 14),
          customBarrelMat
        );
        barrelMesh.rotation.y = yaw;
        const gy = Math.max(baseY, getGroundHeightAt(x, z, m.ramps));
        barrelMesh.position.set(x, gy + height / 2, z);
        m.mapGroup.add(barrelMesh);

        m.barrels.push({
          mesh: barrelMesh,
          homeX: x,
          homeZ: z,
          vx: 0,
          vz: 0,
          rotSpeed: 0
        });
      }
    }

    const prevDispose = m.dispose;
    m.dispose = () =>
      prevDispose([customRampMat, customBoxMat, customConeMat, customBarrelMat]);
    return m;
  }

  const builtInMaps = [
    { name: 'Highway & Drift', build: buildCityDriftMap },
    { name: 'Stunt Ramp Arena', build: buildStuntArenaMap },
    { name: 'Industrial Barrel Yard', build: buildIndustrialYardMap },
    { name: 'Neon Night Track', build: buildNeonTrackMap },
    { name: 'Slalom Challenge', build: buildSlalomChallengeMap },
    { name: 'Moving Hazard Gauntlet', build: buildMovingHazardMap }
  ];

  return {
    builtInMaps,
    buildCustomMapFromData
  };
}