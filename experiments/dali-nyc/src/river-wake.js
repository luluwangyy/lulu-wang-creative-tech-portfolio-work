// Deterministic water disturbance from the DALI rig's actual leg/water intersections.
const RiverWake = (() => {
  const STEP = 0.145;
  const HISTORY = 3.8;
  const FOAM_LIMIT = 122;
  const SPRAY_LIMIT = 520;
  const smooth = (low, high, x) => {
    const f = Math.min(1, Math.max(0, (x - low) / (high - low)));
    return f * f * (3 - 2 * f);
  };
  const hash = number => {
    let bits = Math.imul((number ^ 1533875227) >>> 0, 0x45d9f3b);
    bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b);
    return ((bits ^ (bits >>> 16)) >>> 0) / 4294967296;
  };
  const kink = q => {
    if (q < .34) return q / .34;
    if (q < .58) return 1 - 1.8 * (q - .34) / .24;
    if (q < .80) return -.8 + 1.4 * (q - .58) / .22;
    return .6 - .6 * (q - .80) / .20;
  };

  const foamVertex = /* glsl */`
    attribute vec3 aCenter;
    attribute vec2 aForward,aHalf;
    attribute vec4 aWake;
    varying vec2 vL;
    varying vec3 vW;
    varying vec4 vA;
    void main(){
      vL=position.xz;
      vA=aWake;
      vec2 side=vec2(-aForward.y,aForward.x);
      vec2 xz=aForward*position.x*aHalf.x+side*position.z*aHalf.y;
      vW=aCenter+vec3(xz.x,0.,xz.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
    }
  `;

  const foamFragment = /* glsl */`
    uniform vec3 uCrest,uTrough,uSunColor,uWakeSun;
    uniform float uOpacity,uWakeTime;
    varying vec2 vL;
    varying vec3 vW;
    varying vec4 vA;
    float wfHash(vec2 p){
      vec3 q=fract(vec3(p.xyx)*.1031);
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float wfNoise(vec2 p){
      vec2 a=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(wfHash(a),wfHash(a+vec2(1.,0.)),f.x),mix(wfHash(a+vec2(0.,1.)),wfHash(a+vec2(1.,1.)),f.x),f.y);
    }
    float thin(float a,float c,float w,float px){
      return 1.-smoothstep(w,w+max(px,.014),abs(a-c));
    }
    void main(){
      float age=vA.x, strength=vA.y, seed=vA.z, live=vA.w;
      vec2 q=vL;
      float raw=length(q);
      float v=max(.045,fwidth(raw));
      vec2 phaseUV=q*vec2(4.8,6.9)+vec2(seed*21.,age*.8);
      float e=wfNoise(phaseUV);
      float detail=wfNoise(q*vec2(13.,17.)+seed*46.);
      float angle=atan(q.y,q.x);
      float radius=raw+(e-.5)*.12+.015*sin(angle*7.+seed*30.);
      float local=1.-smoothstep(.72,.99,raw);
      float thinA=thin(radius,.66,.025,v);
      float thinB=thin(radius,.50,.026,v);
      float thinC=thin(radius,.35,.026,v);
      float ridge=thinA*.64+thinB*.42+thinC*.27;
      float grain=smoothstep(.18,.77,detail)*smoothstep(.15,.71,e);
      float streak=wfNoise(q*vec2(3.1,22.)+seed*4.);
      float breakers=(thinA*.73+thinB*.31)*(.09+.91*grain);
      float bubbles=smoothstep(.61,.87,detail)*(1.-smoothstep(.29,.62,raw))*.73;
      float feather=local*mix(.28,1.,smoothstep(-.60,.55,-q.x));
      float wall=length(vec2(q.x*.77,q.y));
      float core=(1.-smoothstep(.03,.57,wall))*(.2+.8*streak);
      float airy=live*(core*.35+bubbles*.64)*(0.92+.08*sin(uWakeTime*6.+seed*17.));
      float crest=(breakers*.70+airy)*feather;
      float dark=(ridge*.12+live*core*.14)*feather*(1.-clamp(crest,0.,1.));
      vec3 look=normalize(cameraPosition-vW);
      float lightRim=pow(max(0.,dot(normalize(vec3(look.x,.05,look.z)),normalize(vec3(-uWakeSun.x,.05,-uWakeSun.z)))),5.);
      vec3 highlighted=mix(uCrest,uSunColor,lightRim*.18)*(.73+.27*detail);
      float alpha=strength*uOpacity*clamp(crest+dark,0.,1.);
      if(alpha<.006)discard;
      gl_FragColor=vec4(mix(uTrough,highlighted,crest/max(.001,crest+dark)),alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  const sprayVertex = /* glsl */`
    attribute float aOpacity,aSize,aSeed;
    uniform float uWakeHeight;
    varying float vOpacity,vSeed;
    void main(){
      vOpacity=aOpacity;
      vSeed=aSeed;
      vec4 p=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*p;
      gl_PointSize=clamp(uWakeHeight*projectionMatrix[1][1]*aSize/max(1.,-p.z)*.5,.7,22.);
    }
  `;

  const sprayFragment = /* glsl */`
    uniform vec3 uSprayColor,uSpraySun;
    uniform float uOpacity;
    varying float vOpacity,vSeed;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      p.x*=1.03+.63*vSeed;
      float radial=dot(p,p);
      float a=pow(max(0.,1.-radial),1.27)*vOpacity*uOpacity;
      if(a<.005)discard;
      gl_FragColor=vec4(mix(uSprayColor,uSpraySun,vSeed*.27),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  function create(THREE, scene, options) {
    const { elephant, poseAt } = options;
    const waterY = options.waterY ?? 0;
    const bedY = options.groundY ?? -8;
    const flow = options.velocity ?? new THREE.Vector3(.26, 0, .49);
    const opacity = { value: options.opacity ?? 1 };
    const warm = new THREE.Color(options.sunColor ?? '#f0af91');
    const wakeSun = (options.sunDir ?? new THREE.Vector3(-.5, .24, .8)).clone().normalize();
    const displayScale = options.disturbanceScale ?? 1;
    const waterContains = options.waterContains ?? (() => true);
    const group = new THREE.Group();
    group.name = 'Water contact, expanding waves and ballistic spray';
    scene.add(group);

    function field(geometry, name, n, count, instanced) {
      const data = new Float32Array(n * count);
      const attribute = instanced ? new THREE.InstancedBufferAttribute(data, n) : new THREE.BufferAttribute(data, n);
      geometry.setAttribute(name, attribute.setUsage(THREE.DynamicDrawUsage));
      return attribute;
    }

    const surface = new THREE.InstancedBufferGeometry();
    surface.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, 1], 3));
    surface.setIndex([0, 1, 2, 2, 1, 3]);
    surface.instanceCount = 0;
    const foamCenter = field(surface, 'aCenter', 3, FOAM_LIMIT, true);
    const foamForward = field(surface, 'aForward', 2, FOAM_LIMIT, true);
    const foamHalf = field(surface, 'aHalf', 2, FOAM_LIMIT, true);
    const foamWave = field(surface, 'aWake', 4, FOAM_LIMIT, true);
    const wakeTime = { value: 0 };
    const foam = new THREE.Mesh(surface, new THREE.ShaderMaterial({
      uniforms: {
        uCrest: { value: new THREE.Color(options.foamColor ?? '#bacbd2') },
        uTrough: { value: new THREE.Color(options.troughColor ?? '#263c52') },
        uSunColor: { value: warm }, uWakeSun: { value: wakeSun },
        uOpacity: opacity, uWakeTime: wakeTime
      },
      vertexShader: foamVertex,
      fragmentShader: foamFragment,
      transparent: true, depthTest: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    }));
    foam.name = 'Disrupted surface and broken foam crests';
    foam.renderOrder = options.foamOrder ?? 6;
    foam.frustumCulled = false;
    group.add(foam);

    const particles = new THREE.BufferGeometry();
    particles.setDrawRange(0, 0);
    const sprayPos = field(particles, 'position', 3, SPRAY_LIMIT, false);
    const sprayOpacity = field(particles, 'aOpacity', 1, SPRAY_LIMIT, false);
    const spraySize = field(particles, 'aSize', 1, SPRAY_LIMIT, false);
    const spraySeed = field(particles, 'aSeed', 1, SPRAY_LIMIT, false);
    const viewport = new THREE.Vector4();
    const sprayHeight = { value: 1080 };
    const spray = new THREE.Points(particles, new THREE.ShaderMaterial({
      uniforms: {
        uSprayColor: { value: new THREE.Color(options.sprayColor ?? '#a9c7d5') },
        uSpraySun: { value: warm }, uOpacity: opacity, uWakeHeight: sprayHeight
      },
      vertexShader: sprayVertex,
      fragmentShader: sprayFragment,
      blending: options.sprayBlending ?? THREE.AdditiveBlending,
      transparent: true, depthTest: true, depthWrite: false
    }));
    spray.name = 'Water drops and backlit mist';
    spray.frustumCulled = false;
    spray.renderOrder = options.sprayOrder ?? 8;
    spray.onBeforeRender = renderer => { sprayHeight.value = renderer.getCurrentViewport(viewport).w; };
    group.add(spray);

    function at(heading) {
      const dx = Math.cos(heading);
      const dz = Math.sin(heading);
      return elephant.feet.map(leg => {
        const hip = leg.uH.value, foot = leg.uF.value;
        if (foot.y > waterY || hip.y <= waterY) return null;
        const q = (hip.y - waterY) / (hip.y - foot.y);
        const bend = leg.uBend.value * kink(q);
        const x = hip.x + (foot.x - hip.x) * q + dx * bend;
        const z = hip.z + (foot.z - hip.z) * q + dz * bend;
        if (!waterContains(x, z)) return null;
        return { x, z, submersion: waterY - foot.y, dx, dz, planted: leg.planted };
      });
    }

    const trailing = new Map();
    function pose(time) {
      return { groundY: bedY, heading: 0, ...poseAt(time) };
    }
    function snapshot(tick) {
      if (trailing.has(tick)) return trailing.get(tick);
      const t = tick * STEP;
      const next = pose(t);
      elephant.update(t, next);
      const intersections = at(next.heading);
      trailing.set(tick, intersections);
      return intersections;
    }

    function motion(hit, past, seconds) {
      if (!past) return { vx: hit.dx, vz: hit.dz, activity: .90, entry: true };
      const vx = (hit.x - past.x) / seconds;
      const vz = (hit.z - past.z) / seconds;
      const speed = Math.hypot(vx, vz);
      const descent = Math.max(0, hit.submersion - past.submersion) / seconds;
      return { vx, vz, activity: .64 * smooth(.35, 14, speed) + .43 * smooth(.55, 10, descent), entry: false };
    }

    function update(t, currentPose) {
      let foamCount = 0;
      let sprayCount = 0;
      const tickMax = Math.floor(t / STEP);
      const tickMin = Math.floor((t - HISTORY) / STEP);
      wakeTime.value = t;

      function surfaceStroke(x, z, dx, dz, age, amplitude, width, length, salt, live) {
        if (foamCount >= FOAM_LIMIT || amplitude < .010) return;
        const id = foamCount++;
        foamCenter.setXYZ(id, x, waterY + .022, z);
        foamForward.setXY(id, dx, dz);
        foamHalf.setXY(id, length * displayScale, width * displayScale);
        foamWave.setXYZW(id, age, amplitude, salt, live);
      }

      function launchDrops(hit, move, event, age, directionX, directionZ) {
        const quantity = Math.round(move.activity * (move.entry ? 20 : 11));
        for (let i = 0; i < quantity && sprayCount < SPRAY_LIMIT; i++) {
          const salt = event * 12911 + 17 * i;
          const lapse = age - hash(salt + 1) * .095;
          if (lapse < 0 || lapse > 1.45) continue;
          const side = hash(salt + 2) * 2 - 1;
          const longitudinal = hash(salt + 3) * 2 - .90;
          const thrust = 2.8 + 9.3 * hash(salt + 4) * (.32 + .68 * move.activity);
          const rise = .65 + lapse * thrust - 4.76 * lapse * lapse;
          if (rise <= .05) continue;
          const d = (1.35 + lapse * (2.3 + hash(salt + 5) * 4.5)) * displayScale;
          const x = hit.x + directionX * (longitudinal * d) - directionZ * side * d + flow.x * lapse;
          const z = hit.z + directionZ * (longitudinal * d) + directionX * side * d + flow.z * lapse;
          if (!waterContains(x, z)) continue;
          const id = sprayCount++;
          const brightness = .17 + .23 * hash(salt + 6);
          const fade = smooth(0, .13, lapse) * (1 - smooth(.62, 1.39, lapse));
          sprayPos.setXYZ(id, x, waterY + rise, z);
          sprayOpacity.setX(id, brightness * fade * move.activity);
          spraySize.setX(id, (.36 + hash(salt + 7) ** 2 * 1.47) * displayScale);
          spraySeed.setX(id, hash(salt + 8));
        }
      }

      for (let tick = tickMin; tick <= tickMax; tick++) {
        const age = t - tick * STEP;
        if (age >= HISTORY || age < 0) continue;
        const before = snapshot(tick - 1);
        snapshot(tick).forEach((hit, foot) => {
          if (!hit) return;
          const move = motion(hit, before[foot], STEP);
          if (move.activity < .024) return;
          const speed = Math.hypot(move.vx, move.vz);
          const dx = speed > .35 ? move.vx / speed : hit.dx;
          const dz = speed > .35 ? move.vz / speed : hit.dz;
          const key = (tick + 100003) * 11 + foot;
          const driftX = hit.x + flow.x * age - dx * age * 1.05;
          const driftZ = hit.z + flow.z * age - dz * age * 1.05;
          const spread = 1.62 + (1.9 + move.activity * 1.15) * age ** .79;
          const fade = (1 - age / HISTORY) ** 1.6;
          surfaceStroke(driftX, driftZ, dx, dz, age, (.12 + .43 * move.activity) * fade,
            spread, spread * (1.12 + .19 * move.activity), hash(key), 0);
          if (age < 1.53) launchDrops(hit, move, key, age, dx, dz);
        });
      }

      const mainPose = { ...pose(t), ...currentPose };
      elephant.update(t, mainPose);
      const contacts = at(mainPose.heading);
      contacts.forEach((hit, foot) => {
        if (!hit) return;
        const lookback = tickMax - 1;
        const past = trailing.get(lookback)?.[foot];
        const move = motion(hit, past, Math.max(STEP, t - lookback * STEP));
        const speed = Math.hypot(move.vx, move.vz);
        const dx = speed > .5 ? move.vx / speed : hit.dx;
        const dz = speed > .5 ? move.vz / speed : hit.dz;
        const strength = .29 + .55 * move.activity;
        surfaceStroke(hit.x - dx * .3, hit.z - dz * .3, dx, dz, 0, strength,
          3.15 + 2.30 * move.activity, 4.10 + 3.2 * move.activity, hash(foot + 991), 1);
      });

      const low = tickMin - 8, high = tickMax + 8;
      for (const key of trailing.keys()) if (key < low || key > high) trailing.delete(key);
      surface.instanceCount = foamCount;
      particles.setDrawRange(0, sprayCount);
      for (const a of [foamCenter, foamForward, foamHalf, foamWave, sprayPos, sprayOpacity, spraySize, spraySeed]) a.needsUpdate = true;
      return { foam: foamCount, spray: sprayCount, contacts };
    }

    return { group, update, opacity };
  }

  return { create };
})();
