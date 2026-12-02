// Both looks read the same live GPU deformation uniforms as the film elephant.
function createRecordingModelLook(THREE, herd, { waterY = 0 } = {}) {
  const modelScene = new THREE.Scene();
  const modelGroup = new THREE.Group();
  const overlay = new THREE.Group();
  modelGroup.name = 'Grayscale animated elephant models';
  overlay.name = 'Animated triangle-to-film reveal';
  modelScene.add(modelGroup);
  const accentCache = new WeakMap();
  const wireCache = new WeakMap();
  let wireBody;
  const clamp = THREE.MathUtils.clamp;
  const surfaceFloor = { value: waterY - .075 };
  const frameDither = /* glsl */`
    float modelDither(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
  `;

  function materialType(object) {
    const attributes = object.geometry.attributes;
    if (attributes.aT) return 'leg';
    if (attributes.aP) return 'fringe';
    if (attributes.aTr) return 'body';
    if (object.material.defines?.EARS) return 'ear';
    switch (object.material.defines?.KIND) {
      case 1: return 'ivory';
      case 2: return 'obelisk';
      case 3: return 'cloth';
      default: return 'tail';
    }
  }

  function makeShader(source, vertex, fragmentShader, uniforms, settings = {}) {
    const shader = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader, uniforms: { ...source.uniforms, ...uniforms },
      defines: { ...source.defines, ...settings.defines }, side: source.side,
      transparent: settings.transparent ?? false, depthWrite: settings.depthWrite ?? true,
      toneMapped: settings.toneMapped ?? true
    });
    shader.defaultAttributeValues.aSway = [0];
    shader.defaultAttributeValues.aTr = [-1, 0, 0];
    return shader;
  }

  function neutralClay(source, type, record) {
    const values = { body: .66, ear: .64, leg: .66, fringe: .37, tail: .58, ivory: .87, obelisk: .58, cloth: .54 };
    return makeShader(source, source.vertexShader, /* glsl */`
      varying vec3 vW;
      #ifdef REEL_FRINGE
      varying vec3 vP;
      #else
      varying vec3 vN;
      #endif
      #ifdef REEL_BODY
      varying vec3 vO;
      #endif
      #ifdef REEL_CLOTH
      varying vec2 vUv;
      #endif
      uniform float uRecordModelAmount,uRecordModelFloor,uRecordAlbedo;
      ${frameDither}
      void main(){
        if(vW.y<uRecordModelFloor)discard;
        if(uRecordModelAmount<.999&&modelDither()>uRecordModelAmount)discard;
        #ifdef REEL_FRINGE
        if(vP.y>.89-.10*sin(vP.z*65.))discard;
        vec3 n=normalize(cross(dFdx(vW),dFdy(vW)));
        #else
        vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.);
        #endif
        vec3 v=normalize(cameraPosition-vW);
        vec3 key=normalize(vec3(-.46,.79,.41));
        float direct=max(0.,dot(n,key));
        float upper=max(0.,n.y);
        float bounce=.15+.08*max(0.,-n.y);
        float l=uRecordAlbedo*(bounce+.61*direct+.22*upper);
        float facing=max(0.,dot(n,v));
        float rim=pow(1.-facing,2.15)*smoothstep(-.34,.78,dot(n,vec3(.51,.25,-.40)));
        l+=rim*.061;
        #ifdef REEL_BODY
        float eye=1.-smoothstep(.115,.33,length((vO.xy-vec2(9.02,1.22))*vec2(.86,1.23)));
        l*=1.-.53*eye*step(.54,abs(vO.z));
        #endif
        #ifdef REEL_CLOTH
        float edge=min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y));
        l*=.90+.10*smoothstep(.025,.070,edge);
        #endif
        gl_FragColor=vec4(vec3(l),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `, {
      uRecordModelAmount: record.modelAmount, uRecordModelFloor: surfaceFloor, uRecordAlbedo: { value: values[type] }
    }, { defines: {
      ...(type === 'fringe' ? { REEL_FRINGE: 1 } : {}), ...(type === 'body' ? { REEL_BODY: 1 } : {}),
      ...(type === 'cloth' ? { REEL_CLOTH: 1 } : {})
    } });
  }

  function recordsForStrip(geometry, columns, rings, rails) {
    const rows = geometry.attributes.position.count / columns;
    if (!Number.isInteger(rows)) return null;
    const result = [];
    for (const i of rings.filter(ring => ring >= 0 && ring < rows)) {
      for (let j = 1; j < columns; j++) result.push(i * columns + j - 1, i * columns + j);
    }
    for (const j of rails) {
      for (let i = 1; i < rows; i++) result.push((i - 1) * columns + j, i * columns + j);
    }
    return result;
  }

  function accents(geometry, type) {
    if (accentCache.has(geometry)) return accentCache.get(geometry);
    let index = null;
    let result = null;
    if (type === 'leg') index = recordsForStrip(geometry, 13, [0, 26, 54, 92, 128, 155], [0, 4, 8]);
    if (type === 'ear') index = recordsForStrip(geometry, 17, [0, 8, 17, 25, 34], [0, 5, 10, 16]);
    if (type === 'ivory') index = recordsForStrip(geometry, 11, [0, 14, 28], [0, 5]);
    if (type === 'cloth') index = recordsForStrip(geometry, 91, [0, 15, 30, 45, 60], [0, 17, 35, 55, 73, 90]);
    if (type === 'obelisk') result = new THREE.EdgesGeometry(geometry, 17);
    if (index?.length) {
      result = new THREE.BufferGeometry();
      for (const [name, value] of Object.entries(geometry.attributes)) result.setAttribute(name, value);
      result.setIndex(index);
    }
    accentCache.set(geometry, result);
    return result;
  }

  function selectedShellEdges(geometry, cell) {
    const position = geometry.attributes.position;
    const faces = geometry.index.array;
    const recorded = new Set();
    const index = [];
    const span = cell * 2.75;
    const isLine = value => Math.abs(value - span * Math.round(value / span)) <= cell * .55;

    function add(a, b) {
      const hash = Math.min(a, b) * 0x100000 + Math.max(a, b);
      if (recorded.has(hash)) return;
      recorded.add(hash);
      const mx = (position.getX(a) + position.getX(b)) * .5;
      const my = (position.getY(a) + position.getY(b)) * .5;
      const mz = (position.getZ(a) + position.getZ(b)) * .5;
      const dx = Math.abs(position.getX(a) - position.getX(b));
      const dy = Math.abs(position.getY(a) - position.getY(b));
      const dz = Math.abs(position.getZ(a) - position.getZ(b));
      const across = dx >= dy && dx >= dz;
      const contour = across ? isLine(my) || isLine(mz + .29)
        : dy >= dz ? isLine(mx) || isLine(mz + .29) : isLine(mx) || isLine(my);
      const tip = mx > 9.1 && position.getY(a) < 41.6;
      if (contour || tip) index.push(a, b);
    }

    for (let i = 0; i + 5 < faces.length; i += 6) {
      const a = [faces[i], faces[i + 1], faces[i + 2]];
      const b = [faces[i + 3], faces[i + 4], faces[i + 5]];
      const shared = a.filter(vertex => b.includes(vertex));
      for (const triangle of [a, b]) {
        for (let j = 0; j < 3; j++) {
          const first = triangle[j], second = triangle[(j + 1) % 3];
          if (!shared.includes(first) || !shared.includes(second)) add(first, second);
        }
      }
    }
    return index;
  }

  function fringeLines(geometry) {
    const params = geometry.attributes.aP;
    const lines = [];
    let strip = 0;
    for (let i = 3; i < params.count; i += 3) {
      if (params.getY(i) <= params.getY(i - 3)) {
        strip++;
        continue;
      }
      if (strip % 2 === 0 && params.getY(i) < .73) lines.push(i - 2, i + 1);
    }
    return lines;
  }

  function wireGeometry(geometry, type) {
    if (type === 'body') {
      if (!wireBody) {
        const cell = .58;
        const proxy = DaliElephant.create(THREE, new THREE.Scene(), { cell, obelisk: false, trumpet: false, shadows: false });
        const base = proxy.group.children.find(object => object.geometry?.attributes.aTr).geometry;
        wireBody = new THREE.BufferGeometry();
        for (const [name, value] of Object.entries(base.attributes)) wireBody.setAttribute(name, value);
        wireBody.setIndex(selectedShellEdges(base, cell));
      }
      return wireBody;
    }
    if (type !== 'tail' && type !== 'fringe') return accents(geometry, type);
    if (wireCache.has(geometry)) return wireCache.get(geometry);
    const index = type === 'fringe' ? fringeLines(geometry) : recordsForStrip(geometry, 9, [0, 8, 16, 24], [0, 4]);
    const wire = new THREE.BufferGeometry();
    for (const [name, value] of Object.entries(geometry.attributes)) wire.setAttribute(name, value);
    wire.setIndex(index);
    wireCache.set(geometry, wire);
    return wire;
  }

  function liftLineDepth(vertex, amount) {
    return vertex.replace(/}\s*$/, `
      vec4 recordView=viewMatrix*vec4(vW,1.);
      recordView.z+=${amount.toFixed(4)};
      vec4 recordClip=projectionMatrix*recordView;
      gl_Position.z=recordClip.z*gl_Position.w/recordClip.w;
    }`);
  }

  function lineOverlay(source, type, record, upper) {
    const hasNormal = type !== 'fringe' && type !== 'obelisk';
    const color = new THREE.Color(upper ? '#f0f3f1' : '#d2d2d2');
    const contrast = upper ? ({ body: .57, fringe: .31, cloth: .50, leg: .64 })[type] ?? .71 : type === 'leg' ? .32 : .26;
    return makeShader(source, liftLineDepth(source.vertexShader, upper ? .54 : .35), /* glsl */`
      varying vec3 vW;
      #ifdef REEL_LINE_NORMAL
      varying vec3 vN;
      #endif
      #ifdef REEL_LINE_FRINGE
      varying vec3 vP;
      #endif
      uniform vec3 uRecordingWireColor;
      uniform float uRecordingWireAlpha,uRecordWireFloor,uRecordingLineContrast,uRecordingWireHeight;
      uniform vec2 uRecordingWireSweep;
      ${frameDither}
      void main(){
        if(vW.y<uRecordWireFloor)discard;
        float a=uRecordingWireAlpha*uRecordingLineContrast;
        #ifdef REEL_UPPER_LINE
        float y=clamp((vW.y-uRecordWireFloor)/max(1.,uRecordingWireHeight),0.,1.);
        float rise=(uRecordingWireSweep.x*1.13)-.025;
        float fade=(uRecordingWireSweep.y*1.17)-.080;
        a*=(1.-smoothstep(rise-.072,rise+.034,y))*smoothstep(fade-.065,fade+.024,y);
        #else
        if(uRecordingWireAlpha<.999&&modelDither()>uRecordingWireAlpha)discard;
        #endif
        #ifdef REEL_LINE_FRINGE
        if(vP.y>.90-.10*sin(vP.z*65.))discard;
        #endif
        #ifdef REEL_LINE_NORMAL
        float facing=dot(normalize(vN),normalize(cameraPosition-vW));
        #ifdef EARS
        facing=abs(facing);
        #endif
        a*=smoothstep(-.19,.16,facing);
        #endif
        if(a<.007)discard;
        gl_FragColor=vec4(uRecordingWireColor,a);
        #include <colorspace_fragment>
      }
    `, {
      uRecordingWireColor: { value: color }, uRecordingWireAlpha: upper ? record.wireAmount : record.modelAmount,
      uRecordWireFloor: surfaceFloor, uRecordingLineContrast: { value: contrast },
      uRecordingWireHeight: { value: record.height }, uRecordingWireSweep: record.sweep
    }, { transparent: true, depthWrite: false, toneMapped: false, defines: {
      ...(upper ? { REEL_UPPER_LINE: 1 } : {}), ...(hasNormal ? { REEL_LINE_NORMAL: 1 } : {}),
      ...(type === 'fringe' ? { REEL_LINE_FRINGE: 1 } : {})
    } });
  }

  function cloneInto(source, target, object) {
    object.frustumCulled = false;
    object.matrixAutoUpdate = false;
    target.add(object);
    return { source, object };
  }

  const records = herd.map(entry => {
    const elephant = entry.elephant ?? entry;
    const source = elephant.group;
    const model = new THREE.Group();
    const upper = new THREE.Group();
    model.matrixAutoUpdate = upper.matrixAutoUpdate = false;
    modelGroup.add(model);
    overlay.add(upper);
    const height = entry.height ?? elephant.scale * 53.61;
    const record = { source, height, model, upper, modelAmount: { value: 1 }, wireAmount: { value: 0 },
      sweep: { value: new THREE.Vector2(1, 0) }, modelMeshes: [], upperMeshes: [] };
    source.traverse(object => {
      if (!object.isMesh || !object.material?.isShaderMaterial || !/varying[^;]*\bvW\b/.test(object.material.vertexShader)) return;
      const type = materialType(object);
      const original = object.material;
      const clay = new THREE.Mesh(object.geometry, neutralClay(original, type, record));
      clay.name = `Grayscale ${type}`;
      record.modelMeshes.push(cloneInto(object, model, clay));

      const accentGeometry = accents(object.geometry, type);
      if (accentGeometry) {
        const line = new THREE.LineSegments(accentGeometry, lineOverlay(original, type, record, false));
        line.name = `Clay detail ${type}`;
        line.renderOrder = 3;
        record.modelMeshes.push(cloneInto(object, model, line));
      }

      const shape = wireGeometry(object.geometry, type);
      if (shape) {
        const wire = new THREE.LineSegments(shape, lineOverlay(original, type, record, true));
        wire.name = `Live deformed topology ${type}`;
        wire.renderOrder = 7;
        record.upperMeshes.push(cloneInto(object, upper, wire));
      }
    });
    return record;
  });

  function syncMeshes(record, group, list, visible) {
    group.visible = visible;
    if (!visible) return;
    group.matrix.copy(record.source.matrixWorld);
    group.matrixWorldNeedsUpdate = true;
    for (const { source, object } of list) {
      object.visible = source.visible;
      object.matrix.copy(source.matrix);
      object.matrixWorldNeedsUpdate = true;
    }
  }

  function update({ amounts, wires, reveal = true } = {}) {
    for (const [index, record] of records.entries()) {
      const amount = clamp(amounts?.[index] ?? (record.source.visible ? 1 : 0), 0, 1);
      const wire = wires?.[index];
      const stroke = clamp(wire?.opacity ?? 0, 0, 1);
      record.modelAmount.value = reveal ? amount : Number(amount > .008);
      record.wireAmount.value = stroke;
      record.sweep.value.set(clamp(wire?.progress ?? 1, 0, 1), clamp(wire?.dissolve ?? 0, 0, 1));
      if (amount > .008 || stroke > .008) record.source.updateWorldMatrix(true, true);
      syncMeshes(record, record.model, record.modelMeshes, amount > .008);
      syncMeshes(record, record.upper, record.upperMeshes, stroke > .008);
    }
  }

  update();
  return { modelScene, overlay, update };
}
